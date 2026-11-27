// lib/brief.js — deterministic 7-section repo brief (「速览」) assembled from the
// cached wiki pages on disk. No network, no LLM: it excerpts the DeepWiki pages
// the repo already has, mapping page TITLES onto the fixed section template of
// the deepwiki-brief skill (skill/SKILL.md), so the panel can show a usable
// first-read document the moment a fetch succeeds. Section bodies are capped;
// the polished AI write-up stays the skill's job in the session.

import fs from 'node:fs/promises';
import path from 'node:path';

import { repoDirPath } from './cache.js';

// The seven fixed section titles mirror skill/SKILL.md's 7段式 template.
export const SECTION_TITLES = [
  '一句话定位 + 它解决什么问题',
  '核心理念 / 为什么这么设计',
  '快速上手：安装 + 最小可运行示例',
  '核心概念与 API 地图',
  '架构一览',
  '边界与坑：不适用场景、易错点',
  '深入阅读路径',
];

// Title-regex pools per section (1..6); section 7 lists every page.
const SECTION_MATCHERS = [
  [/overview|introduction|^intro\b|what is/i], // s1
  [/philosoph|design|rationale|\bwhy\b|principles|goals|trade-?offs?|comparison/i], // s2
  [/quick ?start|getting started|installation|\binstall\b|setup|tutorial|\bstart\b/i], // s3
  [/concept|configuration|\bapi\b|reference|usage|options|components?|type system|parameters?|settings|handling|management|making/i], // s4
  [/architect|internals?|under the hood|how it works|lifecycle|pipeline|structure|utilities|engine|platform|backend|frontend|runtime|deployment|infrastructure|integration|scheduling|dispatch|workflow|service|subsystem|module/i], // s5
  [/limitation|caveat|troubleshoot|faq|warning|pitfall|best practice|error|gotcha|anti-?pattern|common (mistakes|errors)|cancellation|timeout|limits|security|failure|resilien|constraint|observability|monitoring|operational/i], // s6
];

const DEFAULT_MAX_SECTION_CHARS = 1100;
const DEFAULT_MAX_CONCLUSION_CHARS = 240;
const DEFAULT_MAX_CODE_CHARS = 520;

function isNoiseLine(line) {
  return /^\s*(#{1,6}\s|Page:)/.test(line)
    || /^\s*(Relevant (source )?files|Sources?|References?)\s*[:：]/i.test(line)
    || /^\s*<[a-z/]/i.test(line) // <details>/<summary>/<img>… HTML wrappers
    || /used as context for generating/i.test(line);
}

// "[README.md:38]()" / "[internal/httpapi/server.go:69-96]()" style source
// citations DeepWiki injects after nearly every sentence.
function stripCitations(line) {
  return line
    .replace(/\s*\[[\w./+@$-]+(?::\d+(?:-\d+)?)?\]\([^)]*\)/g, '')
    .replace(/,\s*(?=[.,;:!?])/g, '')
    .replace(/\s+([.,;:!?])/g, '\$1');
}

/** Strip a DeepWiki page down to readable prose paragraphs (no code blocks). */
export function proseParagraphs(text) {
  let noCode = String(text ?? '').replace(/```[^\n]*\n[\s\S]*?```/g, '\n');
  // Per-page source-file lists live inside <details> blocks — drop them whole.
  noCode = noCode.replace(/<details>[\s\S]*?<\/details>/gi, '\n');
  const out = [];
  for (const block of noCode.split(/\n\s*\n/)) {
    const lines = block
      .split(/\r?\n/)
      .filter((l) => !isNoiseLine(l))
      .map((l) => stripCitations(l)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/^\s*[-*]\s+/, '').trim())
      .filter((l) => l !== '');
    if (!lines.length) continue;
    const para = lines.join(' ');
    if (para.replace(/[^\p{L}\p{N}]/gu, '').length < 12) continue; // decoration/rules
    out.push(para);
  }
  return out;
}

function firstCodeBlock(text, capChars) {
  const m = /```([a-zA-Z0-9+#._-]*)\r?\n([\s\S]*?)```/.exec(String(text ?? ''));
  if (!m) return null;
  const lang = m[1] || '';
  let body = m[2].replace(/\s+$/, '');
  let cut = false;
  if (body.length > capChars) { body = body.slice(0, capChars); cut = true; }
  return '```' + lang + '\n' + body + (cut ? '\n…' : '') + '\n```';
}

/** Cut at a sentence boundary near the cap; hard cut + ellipsis otherwise. */
function clamp(text, cap) {
  const s = String(text ?? '').trim();
  if (s.length <= cap) return s;
  const window = s.slice(0, cap);
  const cut = Math.max(
    window.lastIndexOf('. '),
    window.lastIndexOf('! '),
    window.lastIndexOf('? '),
    window.lastIndexOf('。'),
    window.lastIndexOf('！'),
    window.lastIndexOf('？'),
  );
  if (cut > cap * 0.5) return window.slice(0, cut + 1).trim();
  return window.slice(0, cap - 1).replace(/\s+$/, '') + '…';
}

function joinParas(paras, cap) {
  const kept = [];
  let len = 0;
  for (const p of paras) {
    const cost = kept.length ? 2 + p.length : p.length;
    if (len + cost > cap) break;
    kept.push(p);
    len += cost;
  }
  return kept.join('\n\n');
}

function kChars(chars) {
  const k = Number(chars) || 0;
  return k >= 1000 ? (k / 1000).toFixed(1) + 'k' : String(k);
}

function excerptPages(items, perPageChars) {
  const parts = [];
  for (const { page, paras } of items) {
    if (!paras.length) continue;
    parts.push('【' + page.title + '】 ' + clamp(joinParas(paras, perPageChars), perPageChars));
  }
  return parts.join('\n\n');
}

/**
 * Build the 7-section brief for one cached repo.
 *
 * @param {{ repo: string, fetchedAt: string, totalChars: number, splitFailed?: boolean,
 *           pages: Array<{ n: number, title: string, file: string, chars: number }> }} index
 * @param {string} cacheRoot
 * @param {{ maxSectionChars?: number, maxConclusionChars?: number,
 *           maxCodeChars?: number, now?: () => number }} [opts]
 * @returns {Promise<{ repo, fetchedAt, pageCount, totalChars, conclusion,
 *           sections: Array<{ n: number, title: string, body: string|null, pages: string[] }>,
 *           generatedAt }>}
 */
export async function buildBrief(index, cacheRoot, opts = {}) {
  const {
    maxSectionChars = DEFAULT_MAX_SECTION_CHARS,
    maxConclusionChars = DEFAULT_MAX_CONCLUSION_CHARS,
    maxCodeChars = DEFAULT_MAX_CODE_CHARS,
    now = Date.now,
  } = opts;

  const dir = repoDirPath(cacheRoot, index.repo);
  const pages = [...(index.pages ?? [])].sort((a, b) => a.n - b.n);

  const parasOf = new Map(); // page.n -> { paras, raw } (raw null when file missing)
  for (const p of pages) {
    let raw = null;
    try {
      raw = await fs.readFile(path.join(dir, p.file), 'utf8');
    } catch {
      raw = null; // indexed but gone from disk — degrade silently
    }
    parasOf.set(p.n, raw === null ? null : proseParagraphs(raw));
  }
  const paras = (p) => (parasOf.get(p.n) || []);

  const overview = pages.find((p) => SECTION_MATCHERS[0].some((re) => re.test(p.title))) || pages[0] || null;

  // conclusion — the overview page's first real paragraph
  const overviewParas = overview ? paras(overview) : [];
  const conclusion = overviewParas.length
    ? clamp(overviewParas[0], maxConclusionChars)
    : '暂无简介段落，可直接在搜索框向 ' + (index.repo || '该仓库') + ' 提问。';

  const used = new Set(overview ? [overview.n] : []);
  const pick = (sectionIdx, maxPages) =>
    pages.filter((p) => !used.has(p.n) && SECTION_MATCHERS[sectionIdx - 1].some((re) => re.test(p.title))).slice(0, maxPages);

  const sections = [];
  const push = (n, picked, body) => {
    picked.forEach((p) => used.add(p.n));
    const text = body ? clamp(body, maxSectionChars) : null;
    sections.push({ n, title: SECTION_TITLES[n - 1], body: text || null, pages: picked.map((p) => p.title) });
  };

  // s1 — the rest of the overview (what problem it solves, audience).
  {
    const rest = overviewParas.slice(1, 4);
    push(1, overview && rest.length ? [overview] : [], rest.length ? joinParas(rest, maxSectionChars) : '');
  }

  // s2 — design philosophy. Title match first; when no page is titled that
  // way, fall back to an unclaimed page whose opening paragraph argues a
  // rationale (DeepWiki often buries "why" inside implementation pages).
  {
    let picked = pick(2, 1);
    if (!picked.length) {
      picked = pages
        .filter((p) => !used.has(p.n) && /philosoph|design|rationale|trade-?offs?|\bwhy\b|because/i.test((paras(p)[0] || '')))
        .slice(0, 1);
    }
    push(2, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 520));
  }

  // s3 — quick start: first paragraph + first code block.
  {
    const picked = pick(3, 1);
    let body = '';
    if (picked.length) {
      const p = picked[0];
      const raw = parasOf.get(p.n);
      const ps = raw || [];
      if (ps.length) body += clamp(ps[0], 420);
      let code = null;
      try { code = firstCodeBlock(await fs.readFile(path.join(dir, p.file), 'utf8'), maxCodeChars); } catch { code = null; }
      if (code) body += (body ? '\n\n' : '') + code;
    }
    push(3, picked, body);
  }

  // s4 — concept/API map: one line per matched page, size + opening sentence.
  {
    const picked = pick(4, 7);
    const lines = picked
      .map((p) => {
        const ps = paras(p);
        const lead = ps.length ? clamp(ps[0], 90) : '';
        return '- ' + p.title + '（约 ' + kChars(p.chars) + ' 字符' + (lead ? '：' + lead : '') + '）';
      })
      .filter((l) => l !== '- ');
    push(4, picked, lines.join('\n'));
  }

  // s5 — architecture.
  {
    const picked = pick(5, 2);
    push(5, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 460));
  }

  // s6 — limits & gotchas.
  {
    const picked = pick(6, 2);
    push(6, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 460));
  }

  // s7 — reading path: every page, overview-first then numeric order.
  {
    const ordered = [...pages];
    if (overview) ordered.sort((a, b) => (a.n === b.n ? 0 : a.n === overview.n ? -1 : b.n === overview.n ? 1 : a.n - b.n));
    const lines = ordered.map((p) => p.n + '. ' + p.title + '（约 ' + kChars(p.chars) + '）');
    push(7, [], lines.slice(0, 60).join('\n') + (lines.length > 60 ? '\n…' : ''));
  }

  return {
    repo: index.repo,
    fetchedAt: index.fetchedAt ?? null,
    pageCount: pages.length,
    totalChars: Number(index.totalChars) || 0,
    conclusion,
    sections,
    generatedAt: new Date(now()).toISOString(),
  };
}

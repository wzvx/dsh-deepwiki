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

/** 七段标题（面板与提炼管线共用，0.7.0）。 */
export function sectionTitles(lang) {
  return lang === 'en' ? SECTION_TITLES_EN : SECTION_TITLES;
}

// English mirror of SECTION_TITLES, used by the panel when the host
// language is English (0.3.x bilingual: lang=en skips Chinese upstream generation
// entirely and reads the local excerpt path, whose scaffolding must be English too).
export const SECTION_TITLES_EN = [
  'Positioning & the problem it solves',
  'Design philosophy / why it works this way',
  'Quick start: install + minimal example',
  'Core concepts & API map',
  'Architecture at a glance',
  'Limits & gotchas',
  'Suggested reading path',
];

// Title-regex pools per section (1..6); section 7 lists every page.
export const SECTION_MATCHERS = [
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

export function firstCodeBlock(text, capChars) {
  const m = /```([a-zA-Z0-9+#._-]*)\r?\n([\s\S]*?)```/.exec(String(text ?? ''));
  if (!m) return null;
  const lang = m[1] || '';
  let body = m[2].replace(/\s+$/, '');
  let cut = false;
  if (body.length > capChars) { body = body.slice(0, capChars); cut = true; }
  return '```' + lang + '\n' + body + (cut ? '\n…' : '') + '\n```';
}

/** Cut at a sentence boundary near the cap; hard cut + ellipsis otherwise. */
export function clamp(text, cap) {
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

export function joinParas(paras, cap) {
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

function excerptPages(items, perPageChars, en = false) {
  const parts = [];
  for (const { page, paras } of items) {
    if (!paras.length) continue;
    parts.push((en ? '[' + page.title + '] ' : '【' + page.title + '】 ') + clamp(joinParas(paras, perPageChars), perPageChars));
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
 *           maxCodeChars?: number, now?: () => number,
 *           lang?: 'zh' | 'en' }} [opts]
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
    lang = 'zh',
  } = opts;
  const en = lang === 'en';
  const titles = en ? SECTION_TITLES_EN : SECTION_TITLES;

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
    : (en
      ? 'No overview paragraph yet — ask ' + (index.repo || 'this repo') + ' directly in the search box.'
      : '暂无简介段落，可直接在搜索框向 ' + (index.repo || '该仓库') + ' 提问。');

  const used = new Set(overview ? [overview.n] : []);
  const pick = (sectionIdx, maxPages) =>
    pages.filter((p) => !used.has(p.n) && SECTION_MATCHERS[sectionIdx - 1].some((re) => re.test(p.title))).slice(0, maxPages);

  const sections = [];
  const push = (n, picked, body) => {
    picked.forEach((p) => used.add(p.n));
    const text = body ? clamp(body, maxSectionChars) : null;
    sections.push({ n, title: titles[n - 1], body: text || null, pages: picked.map((p) => p.title) });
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
    push(2, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 520, en));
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
        return en
          ? '- ' + p.title + ' (~' + kChars(p.chars) + ' chars' + (lead ? ': ' + lead : '') + ')'
          : '- ' + p.title + '（约 ' + kChars(p.chars) + ' 字符' + (lead ? '：' + lead : '') + '）';
      })
      .filter((l) => l !== '- ');
    push(4, picked, lines.join('\n'));
  }

  // s5 — architecture.
  {
    const picked = pick(5, 2);
    push(5, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 460, en));
  }

  // s6 — limits & gotchas.
  {
    const picked = pick(6, 2);
    push(6, picked, excerptPages(picked.map((p) => ({ page: p, paras: paras(p) })), 460, en));
  }

  // s7 — reading path: every page, overview-first then numeric order.
  {
    const ordered = [...pages];
    if (overview) ordered.sort((a, b) => (a.n === b.n ? 0 : a.n === overview.n ? -1 : b.n === overview.n ? 1 : a.n - b.n));
    const lines = ordered.map((p) => p.n + '. ' + p.title + (en ? ' (~' + kChars(p.chars) + ')' : '（约 ' + kChars(p.chars) + '）'));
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

// ---------------------------------------------------------------------------
// 中文速览（0.3 反馈：「内容没有翻译」）。MCP tools/list 实测（2026-11-27）只有
// repoName/question 参数——没有语言开关，但问答跟随提问语言。因此用一次中文提问
// 让上游按同一套 7 段模板重写整篇文档，结果缓存在 wiki 目录的 wiki.zh.md；缓存
// 头行绑定 index.fetchedAt，刷新 wiki 即失效。上游失败或格式不符时路由回退
// buildBrief（离线英文摘录），面板永不卡死。
// ---------------------------------------------------------------------------

export const BRIEF_ZH_FILE = 'wiki.zh.md';
const BRIEF_ZH_HEAD = /^<!--\s*dsh-deepwiki-brief-zh\s+fetchedAt=(\S*)\s*-->\r?\n/;

export function buildZhPrompt(repo) {
  const outline = SECTION_TITLES.map((title, i) => '## ' + (i + 1) + '. ' + title).join('\n');
  return [
    '请用简体中文为 GitHub 仓库 ' + repo + ' 写一份「速览」文档，帮工程师在 3 分钟内判断是否值得采用。',
    '要求：',
    '- 先用一段以「一句话：」开头的文字给出定位（40 字以内），再依次输出下面 7 个小节；小节标题必须与给定文本逐字一致，不要增删、改名或调换顺序。',
    '- 全文（不含代码示例）控制在 1200 字以内；直接写结论，不要客套话与总结段。',
    '- 只写 DeepWiki 文档中有依据的内容；文档没提到的写「文档未提及」，不要猜测。',
    '- 不要输出 mermaid 图、<details> 块、源码文件列表或 [文件:行号]() 引用；提到页面时用页面标题。',
    '- 第 3 节必须包含一个最小可运行的安装/使用代码块（保留原文命令）。',
    '',
    '输出结构：',
    '一句话：……',
    '',
    outline,
  ].join('\n');
}

/**
 * Parse an upstream Chinese brief into buildBrief's card shape.
 * @param {string} markdown @param {object} index @param {{now?: () => number}} opts
 * @returns {null | {repo, fetchedAt, pageCount, totalChars, conclusion, sections, generatedAt}}
 *   null when the text has fewer than 2 numbered ## sections (caller falls back).
 */
export function parseZhBrief(markdown, index = {}, opts = {}) {
  const { now = Date.now, lang = 'zh' } = opts;
  const titles = sectionTitles(lang);
  const text = String(markdown ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) return null;
  const lines = text.replace(/<details>[\s\S]*?<\/details>/gi, '').split('\n');
  const heads = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = /^##\s*(\d)\s*[.、．]?\s*(.*)$/.exec(lines[i]);
    if (m) heads.push({ i, n: Number(m[1]), title: (m[2] || '').trim() });
  }
  // 正式成文稿至少两个小节才算数；0.7 的定向补写只回一段，minHeads 放宽到 1。
  if (heads.length < (opts.minHeads ?? 2)) return null;
  const first = heads[0].i;
  let conclusion = lines.slice(0, first).join('\n').replace(/^#+\s.*$/gm, '').trim();
  conclusion = conclusion.replace(/^一句话[:：]\s*/, '').trim() || null;
  const byNum = new Map();
  for (let h = 0; h < heads.length; h++) {
    const end = h + 1 < heads.length ? heads[h + 1].i : lines.length;
    const body = lines.slice(heads[h].i + 1, end).join('\n').trim();
    if (!byNum.has(heads[h].n)) byNum.set(heads[h].n, {
      n: heads[h].n,
      title: titles[heads[h].n - 1] || heads[h].title || ('第 ' + heads[h].n + ' 节'),
      body: body || null,
      pages: [],
    });
  }
  const sections = [];
  for (let n = 1; n <= 7; n++) sections.push(byNum.get(n) || { n, title: titles[n - 1], body: null, pages: [] });
  if (!conclusion) {
    const s1 = sections[0].body || '';
    conclusion = (s1.split('\n').find((l) => l.trim() && !/^[#>*-]/.test(l)) || '').slice(0, 160) || null;
  }
  return {
    repo: index.repo ?? null,
    fetchedAt: index.fetchedAt ?? null,
    pageCount: Array.isArray(index.pages) ? index.pages.length : null,
    totalChars: Number(index.totalChars) || 0,
    conclusion,
    sections,
    generatedAt: new Date(now()).toISOString(),
  };
}

/** Read the cached Chinese brief markdown; null when missing or stale. */
export async function readZhBrief(index, cacheRoot) {
  if (!index || !index.repo) return null;
  let raw;
  try {
    raw = await fs.readFile(path.join(repoDirPath(cacheRoot, index.repo), BRIEF_ZH_FILE), 'utf8');
  } catch {
    return null;
  }
  const m = BRIEF_ZH_HEAD.exec(raw);
  if (!m) return null;
  if ((index.fetchedAt ?? '') !== m[1]) return null;
  return raw.slice(m[0].length);
}

/** Best-effort cache write; returns whether it landed. */
export async function writeZhBrief(index, cacheRoot, markdown) {
  try {
    await fs.writeFile(
      path.join(repoDirPath(cacheRoot, index.repo), BRIEF_ZH_FILE),
      '<!-- dsh-deepwiki-brief-zh fetchedAt=' + (index.fetchedAt ?? '') + ' -->\n' + String(markdown ?? ''),
      'utf8',
    );
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 本地摘录的中文译文缓存（0.6.0）。buildBrief 的正文来自缓存页，永远是英文；界面中文
// 时把这批分段交给 lib/translate.js 译一次，结果连同原文分段一起落 brief.local-zh.json。
// fetchedAt 绑定 index.fetchedAt（刷新 wiki 即失效），originals 用来判断缓存还对不对得上
// 当前摘录——段落文本变了（缓存页更新、maxSectionChars 改动）必须重译，不能拼接错位译文。
// ---------------------------------------------------------------------------

export const BRIEF_LOCAL_ZH_FILE = 'brief.local-zh.json';

/**
 * 需要翻译的分段：一句话结论 + 每个非空小节正文。返回 [{text, set(v)}]，set 就地写回
 * 同一个 brief 对象，省掉整篇拷贝。
 * @param {{conclusion?: string|null, sections?: Array<{body?: string|null}>}} brief
 */
export function briefSegments(brief) {
  const slots = [];
  if (brief && brief.conclusion) {
    slots.push({ text: String(brief.conclusion), set: (v) => { brief.conclusion = v } });
  }
  for (const s of (brief && brief.sections) || []) {
    if (s && s.body) slots.push({ text: String(s.body), set: (v) => { s.body = v } });
  }
  return slots;
}

/** Read the cached Chinese translation of the local excerpt; null when missing/stale. */
export async function readLocalZh(index, cacheRoot) {
  if (!index || !index.repo) return null;
  let raw;
  try {
    raw = await fs.readFile(path.join(repoDirPath(cacheRoot, index.repo), BRIEF_LOCAL_ZH_FILE), 'utf8');
  } catch {
    return null;
  }
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || !Array.isArray(obj.segments) || !Array.isArray(obj.originals)) return null;
  if (obj.fetchedAt !== (index.fetchedAt ?? '')) return null;
  if (!obj.segments.length || obj.segments.length !== obj.originals.length) return null;
  if (obj.segments.some((s) => typeof s !== 'string' || !s.trim())) return null;
  if (obj.originals.some((s) => typeof s !== 'string')) return null;
  return { segments: obj.segments, originals: obj.originals, provider: typeof obj.provider === 'string' ? obj.provider : null };
}

/** Best-effort cache write; returns whether it landed. */
export async function writeLocalZh(index, cacheRoot, { originals, segments, provider, now = Date.now }) {
  try {
    await fs.writeFile(
      path.join(repoDirPath(cacheRoot, index.repo), BRIEF_LOCAL_ZH_FILE),
      JSON.stringify({
        fetchedAt: index.fetchedAt ?? '',
        savedAt: new Date(now()).toISOString(),
        provider: provider ?? null,
        originals,
        segments,
      }, null, 2),
      'utf8',
    );
    return true;
  } catch {
    return false;
  }
}
// ---------------------------------------------------------------------------
// 本地 AI 提炼结果的缓存（0.7.0）。lib/synthesize.js 用「看目录 → 检索 → 总结」把缓存页
// 提炼成七段速览：中文界面出中文、英文界面出英文，所以缓存按 lang 分文件。绑定
// index.fetchedAt（重新抓取 wiki 即失效）与 key（检索计划变了也要重写）。
// 存的是成品 brief + 依据页 + 产出它的模型标签，面板据此显示「依据：…」出处行。
// ---------------------------------------------------------------------------

export const BRIEF_LOCAL_AI_FILE = 'brief.local-ai.json';

/** 同一份提炼结果的缓存键：语言 + 检索计划指纹。 */
export function localAiKey(lang, plan) {
  const parts = ((plan && plan.sections) || []).map((s) => s.n + ":" + (s.pages || []).join("-") + ":" + (s.terms || []).join(","));
  return (lang === 'en' ? 'en' : 'zh') + '|' + parts.join(';');
}

/** Read the cached AI brief for this fetch + language; null when missing or stale. */
export async function readLocalAi(index, cacheRoot, lang, plan = null) {
  if (!index || !index.repo) return null;
  let raw;
  try {
    raw = await fs.readFile(path.join(repoDirPath(cacheRoot, index.repo), BRIEF_LOCAL_AI_FILE), 'utf8');
  } catch {
    return null;
  }
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || obj.fetchedAt !== (index.fetchedAt ?? '') || obj.lang !== (lang === 'en' ? 'en' : 'zh')) return null;
  if (!obj.brief || typeof obj.brief !== 'object' || !Array.isArray(obj.brief.sections) || !obj.brief.sections.length) return null;
  if (!obj.brief.conclusion) return null;
  if (plan && obj.key && obj.key !== localAiKey(lang, plan)) return null;
  return { brief: obj.brief, sources: Array.isArray(obj.sources) ? obj.sources : [], provider: typeof obj.provider === 'string' ? obj.provider : null, savedAt: obj.savedAt ?? null, key: obj.key ?? null };
}

/** Best-effort cache write; returns whether it landed. */
export async function writeLocalAi(index, cacheRoot, lang, { brief, sources, provider, plan, now = Date.now }) {
  try {
    await fs.writeFile(
      path.join(repoDirPath(cacheRoot, index.repo), BRIEF_LOCAL_AI_FILE),
      JSON.stringify({
        fetchedAt: index.fetchedAt ?? '',
        lang: lang === 'en' ? 'en' : 'zh',
        key: localAiKey(lang, plan),
        savedAt: new Date(now()).toISOString(),
        provider: provider ?? null,
        sources: sources || [],
        brief,
      }, null, 2),
      'utf8',
    );
    return true;
  } catch {
    return false;
  }
}

/** 语言无关的七段解析（0.7.0 提炼管线用）：同 parseZhBrief，标题按 lang 取。 */
export function parseBriefMarkdown(markdown, index = {}, opts = {}) {
  return parseZhBrief(markdown, index, opts);
}

// lib/synthesize.js — 本地 AI 提炼（0.7.0）。
//
// 面板「本地摘录」不再只是正则摘录：这里把 deepwiki-brief 技能的方法论搬进插件——
// 看目录 → 检索 → 总结。三次以内的宿主模型调用（lib/host-llm.js），中间的材料检索完全本地：
//   1 规划  只喂页目录（几十行），模型给出每段读哪几页 + 页内检索词；解析失败退回启发式选料
//   2 检索  本地执行计划：命中页的首段 + 术语命中段 + 原文代码块，单段 ≤6000 字符、全篇 ≤40000
//   3 成文  材料包交给模型，按七段模板写速览；格式崩了带更硬指令重试一次
//   4 补写  缺段定向补一次（只给缺的那几段的料）
//   5 闸门  段内出现资料里没有的围栏代码 → 丢掉该段正文，由调用方用摘录回填；第 7 段本地兜底
// 任何模型失败都返回 {ok:false, reason}，调用方（lib/api.js）退回 0.6 的纯摘录/翻译路径——
// 面板永远有内容可看。本模块不碰网络：模型只走宿主 ctx.llm，读的是本机缓存页。

import fs from 'node:fs/promises';
import path from 'node:path';

import { repoDirPath } from './cache.js';
import { SECTION_MATCHERS, firstCodeBlock, parseBriefMarkdown, proseParagraphs, sectionTitles } from './brief.js';
import { outputBudget, runHostCall } from './host-llm.js';

// ai = 宿主模型提炼（默认）；deepl = 纯摘录 + 0.6 的翻译路径；off = 纯摘录不加工。
export const SYNTH_PROVIDERS = ['ai', 'deepl', 'off'];
export const SYNTH_DEFAULTS = { provider: 'ai', model: 'auto', timeoutMs: 90000 };
export const SECTION_COUNT = 7;
export const MAX_PAGES_PER_SECTION = 4;
export const MAX_SECTION_MATERIAL_CHARS = 6000;
export const MAX_TOTAL_MATERIAL_CHARS = 40000;
export const MAX_CODE_CHARS = 520;
export const MAX_PATCH_SECTIONS = 4;

const FENCE = '```';
const MODEL_RE = /^[A-Za-z0-9._:/@-]{1,120}$/;
// 哪些小节值得带原文代码块（上手/概念/架构），纯理念段不带
const WANT_CODE = { 1: false, 2: false, 3: true, 4: true, 5: true, 6: false, 7: false };

/**
 * 配置归一 + 0.6 迁移（唯一入口，index.js 与 lib/api.js 共用，避免两处判定漂移）：
 * 显式 aiProvider 合法就用它；否则看旧的 translateProvider——deepl-free 映射成 deepl
 * （保留已配密钥的翻译工作流）、hosted 映射成 ai（提炼质量高于翻译）、auto 是用户在
 * 0.6 里明确关掉加工的意思 → off；完全没有旧键（新装）→ 新默认 ai。
 */
export function normalizeSynthConfig(cfg = {}) {
  const explicit = typeof cfg.aiProvider === 'string' ? cfg.aiProvider.trim() : '';
  const legacy = String(cfg.translateProvider ?? '').trim();
  const migrated = legacy === 'deepl-free' ? 'deepl' : legacy === 'hosted' ? 'ai' : legacy === 'auto' ? 'off' : '';
  const provider = SYNTH_PROVIDERS.includes(explicit) ? explicit : (migrated || SYNTH_DEFAULTS.provider);
  const rawModel = cfg.aiModel ?? (explicit ? '' : cfg.translateModel);
  const model = typeof rawModel === 'string' && MODEL_RE.test(rawModel.trim()) ? rawModel.trim() : 'auto';
  const t = Number(cfg.aiTimeoutMs);
  const timeoutMs = Number.isInteger(t) && t >= 5000 && t <= 300000 ? t : SYNTH_DEFAULTS.timeoutMs;
  return { provider, model, timeoutMs };
}

function normSpace(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function fencesOf(text) {
  return String(text ?? '').split(FENCE).filter((_, i) => i % 2 === 1);
}

// ---------------------------------------------------------------------------
// 1 规划
// ---------------------------------------------------------------------------

export function heuristicPlan(index) {
  const pages = [...(index && index.pages ? index.pages : [])].sort((a, b) => a.n - b.n);
  const sections = [];
  const used = new Set();
  for (let i = 0; i < SECTION_MATCHERS.length; i++) {
    const picked = pages.filter((p) => SECTION_MATCHERS[i].some((re) => re.test(p.title))).slice(0, MAX_PAGES_PER_SECTION);
    picked.forEach((p) => used.add(p.n));
    sections.push({ n: i + 1, pages: picked.map((p) => p.n), terms: [] });
  }
  sections.push({ n: SECTION_COUNT, pages: [], terms: [] });
  // 一段没命中时按体量补料，别让模型空写
  const spare = pages.filter((p) => !used.has(p.n)).sort((a, b) => (Number(b.chars) || 0) - (Number(a.chars) || 0)).map((p) => p.n);
  for (const s of sections) {
    if (s.n === SECTION_COUNT) continue;
    if (!s.pages.length) s.pages = spare.splice(0, 2);
  }
  return { sections, heuristic: true };
}

export function buildPlanPrompt(index, lang = 'zh') {
  const titles = sectionTitles(lang);
  const pages = (index && index.pages) || [];
  const zh = lang !== 'en';
  const L = [];
  L.push(zh
    ? '仓库 ' + ((index && index.repo) || '') + ' 的 DeepWiki 缓存共 ' + pages.length + ' 页，目录如下（编号. 标题 [字符数]）：'
    : 'The DeepWiki cache for ' + ((index && index.repo) || '') + ' has ' + pages.length + ' pages (number. title [chars]):');
  for (const p of pages) L.push(p.n + '. ' + p.title + ' [' + (Number(p.chars) || 0) + ']');
  L.push('');
  L.push(zh ? '目标：写一篇七段中文速览，小节如下：' : 'Goal: a 7-section brief with these sections:');
  titles.forEach((t, i) => L.push((i + 1) + '. ' + t));
  L.push('');
  if (zh) {
    L.push('只输出一个 JSON 对象，形如 {"sections":[{"n":1,"pages":[1,3],"terms":["quick start"]}]}。');
    L.push('规则：n 取 1-7；每段 pages 只写目录里存在的编号，1-4 个；terms 是 0-3 个英文检索词，用来在页内定位段落；第 7 段 pages 给 []。');
    L.push('选材倾向：1 定位与解决什么问题；2 设计取舍；3 安装与最小可运行示例；4 核心概念与 API；5 架构与运行流程；6 边界、限制与坑。');
    L.push('不要输出 JSON 以外的任何文字。');
  } else {
    L.push('Output exactly one JSON object shaped like {"sections":[{"n":1,"pages":[1,3],"terms":["quick start"]}]}.');
    L.push('Rules: n is 1-7; pages lists 1-4 numbers that exist in the directory; terms holds 0-3 English search words; section 7 gets an empty pages list.');
    L.push('Bias: 1 positioning and the problem solved; 2 design trade-offs; 3 install and minimal runnable example; 4 concepts and API; 5 architecture and flow; 6 limits and gotchas.');
    L.push('No prose outside the JSON.');
  }
  return L.join('\n');
}

/** 解析检索计划；不成形（<2 段有效）返回 null，调用方用启发式。 */
export function parsePlan(text, index) {
  const raw = String(text ?? '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let obj;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const known = new Set(((index && index.pages) || []).map((p) => p.n));
  const list = Array.isArray(obj && obj.sections) ? obj.sections : [];
  const byN = new Map();
  for (const s of list) {
    const n = Number(s && s.n);
    if (!Number.isInteger(n) || n < 1 || n > SECTION_COUNT) continue;
    const pages = (Array.isArray(s && s.pages) ? s.pages : [])
      .map((p) => Number(p))
      .filter((p) => known.has(p));
    const terms = (Array.isArray(s && s.terms) ? s.terms : [])
      .map((t) => String(t).trim())
      .filter((t) => t.length >= 2 && t.length <= 40)
      .slice(0, 3);
    if (!pages.length && n !== SECTION_COUNT) continue;
    if (!byN.has(n)) byN.set(n, { n, pages: [...new Set(pages)].slice(0, MAX_PAGES_PER_SECTION), terms });
  }
  if (byN.size < 2) return null;
  const sections = [];
  for (let n = 1; n <= SECTION_COUNT; n++) sections.push(byN.get(n) || { n, pages: [], terms: [] });
  return { sections, heuristic: false };
}
// ---------------------------------------------------------------------------
// 2 检索（纯本地）
// ---------------------------------------------------------------------------

/** 页内选料：术语命中的段落优先，同分保持原文顺序；累计不超过 cap。 */
export function rankParagraphs(paras, terms, cap) {
  const list = (Array.isArray(paras) ? paras : []).map((p) => String(p));
  const words = (Array.isArray(terms) ? terms : []).map(normSpace).filter((t) => t.length >= 2);
  const score = (p, i) => (!words.length ? -Math.min(i, 40) : words.reduce((h, w) => h + (normSpace(p).includes(w) ? 100 : 0), 0) - Math.min(i, 40));
  const ranked = list.map((p, i) => ({ p, i, s: score(p, i) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const kept = [];
  let len = 0;
  for (const r of ranked) {
    const cost = kept.length ? 2 + r.p.length : r.p.length;
    if (len + cost > cap) continue;
    kept.push(r.p);
    len += cost;
  }
  return kept;
}

/**
 * 执行检索计划：拼出给模型看的材料包。单段 ≤maxSectionChars、全篇 ≤maxTotalChars，
 * 每段带出处（【页 n · 标题】），代码块逐字来自缓存页。
 * @returns {Promise<{packet: string, sections: Array, sources: Array<{n:number,title:string}>, chars: number, truncated: boolean}>}
 */
export async function collectMaterial(index, cacheRoot, plan, opts = {}) {
  const {
    lang = 'zh',
    maxSectionChars = MAX_SECTION_MATERIAL_CHARS,
    maxTotalChars = MAX_TOTAL_MATERIAL_CHARS,
    codeCap = MAX_CODE_CHARS,
    readFile = fs.readFile,
  } = opts;
  const titles = sectionTitles(lang);
  const dir = repoDirPath(cacheRoot, index.repo);
  const byNum = new Map(((index && index.pages) || []).map((p) => [p.n, p]));
  const loaded = new Map();
  const load = async (n) => {
    if (loaded.has(n)) return loaded.get(n);
    const p = byNum.get(n);
    let text = null;
    if (p && p.file) {
      try {
        text = await readFile(path.join(dir, p.file), 'utf8');
      } catch {
        text = null;
      }
    }
    loaded.set(n, text);
    return text;
  };
  const sections = [];
  const sources = [];
  let total = 0;
  for (const s of (plan && plan.sections) || []) {
    const title = titles[s.n - 1] || ('第 ' + s.n + ' 节');
    const blocks = [];
    let used = 0;
    for (const n of s.pages || []) {
      if (total >= maxTotalChars) break;
      const page = byNum.get(n);
      if (!page) continue;
      const room = maxSectionChars - used;
      const budget = Math.min(room, maxTotalChars - total);
      if (budget < 400) break;
      const text = await load(n);
      if (!text) continue;
      const head = '【页 ' + n + ' · ' + page.title + '】';
      const body = rankParagraphs(proseParagraphs(text), s.terms, Math.max(200, budget - head.length - 60)).join('\n\n');
      let code = '';
      if (WANT_CODE[s.n]) {
        const c = firstCodeBlock(text, codeCap);
        if (c && head.length + body.length + c.length + 6 <= budget) code = '\n' + c;
      }
      if (!body && !code) continue;
      const chunk = head + (body ? '\n' + body : '') + code;
      blocks.push(chunk);
      used += chunk.length + 2;
      total += chunk.length + 2;
      if (!sources.some((x) => x.n === n)) sources.push({ n, title: page.title });
      if (used >= maxSectionChars) break;
    }
    sections.push({ n: s.n, title, terms: s.terms || [], text: blocks.join('\n\n') });
  }
  const filled = sections.filter((s) => s.text);
  const packet = filled.map((s) => '### ' + s.n + '. ' + s.title + '\n' + s.text).join('\n\n');
  return { packet, sections, sources, chars: packet.length, truncated: total >= maxTotalChars };
}

// ---------------------------------------------------------------------------
// 3 成文 / 4 补写
// ---------------------------------------------------------------------------

/** 成文提示词；missing 非空时是定向补写（只输出那几段），strict 加强格式约束。 */
export function buildWritePrompt(index, packet, lang = 'zh', opts = {}) {
  const { strict = false, missing = null } = opts;
  const titles = sectionTitles(lang);
  const zh = lang !== 'en';
  const L = [];
  L.push(zh
    ? '你是技术编辑。只依据下面资料，为仓库 ' + ((index && index.repo) || '') + ' 写一篇中文速览。资料没有的写「文档未提及」，禁止编造。'
    : 'You are a technical editor. Write an English brief for ' + ((index && index.repo) || '') + ' using ONLY the material below. Where it is silent, say "not covered by the docs". Never invent.');
  L.push('');
  L.push(zh ? '输出格式（硬性要求）：' : 'Output format (strict):');
  L.push(zh ? '第一行：一句话：<60 字以内说清它是什么、解决谁的什么问题>' : 'Line 1: One-liner: <what it is and whose problem it solves, under 25 words>');
  for (let i = 1; i <= SECTION_COUNT; i++) L.push('## ' + i + '. ' + titles[i - 1]);
  L.push(zh
    ? '每段 2-5 行，能列点就列点；除第一行和这 7 个小节之外不要输出任何前言、总结、备注。'
    : '2-5 lines per section, bullets where possible; output nothing besides line 1 and these 7 sections.');
  L.push('');
  L.push(zh ? '内容要求：' : 'Content requirements:');
  L.push(zh ? '1 段：它是什么 + 解决什么问题 + 适合谁用。' : '1: what it is, the problem it solves, who should use it.');
  L.push(zh ? '2 段：2-3 条关键设计取舍（为什么这么设计、替代做法是什么）。' : '2: 2-3 key design trade-offs (why this way, what was the alternative).');
  L.push(zh ? '3 段：能跑起来的最小步骤，命令逐字照抄资料，写明前置条件与需要的凭证。' : '3: minimal steps that actually run; copy commands verbatim; state prerequisites and credentials.');
  L.push(zh ? '4 段：核心概念与 API 地图，一行一个，说明各自用途。' : '4: core concepts / API map, one per line with its purpose.');
  L.push(zh ? '5 段：请求、数据、控制流怎样走通，指出承担各职责的模块。' : '5: how requests, data and control flow move through the system, naming the modules.');
  L.push(zh ? '6 段：真实边界与坑（默认值与安全前提、尚未实现的能力、容易踩的配置）。' : '6: real limits and gotchas (defaults, security premises, unimplemented paths, config traps).');
  L.push(zh ? '7 段：给不同目的的读者 3 条阅读路径，只引用资料里出现过的页名。' : '7: three reading paths for different readers, citing only page titles in the material.');
  L.push(zh ? '代码块与命令必须逐字来自资料，不得改写、翻译或臆造。' : 'Code blocks and commands must be copied verbatim from the material.');
  if (strict) {
    L.push(zh
      ? '注意：上一次输出格式不合格。这次第一行必须是「一句话：」开头，之后只有 7 个 ## 小节，不要任何多余文字。'
      : 'Note: the previous output was malformed. Line 1 must be the one-liner, then only the 7 ## sections.');
  }
  if (Array.isArray(missing) && missing.length) {
    L.push(zh
      ? '这次只输出以下小节（其余段一个字都不要写）：' + missing.join('、')
      : 'Output only these sections this time: ' + missing.join(', '));
  }
  L.push('');
  L.push(zh ? '资料：' : 'Material:');
  L.push(String(packet ?? ''));
  return L.join('\n');
}

/** 第 7 段（阅读路径）本地兜底：页名 + 体量，不花模型。 */
export function readingPathText(index, lang = 'zh') {
  const zh = lang !== 'en';
  const pages = [...((index && index.pages) || [])]
    .sort((a, b) => (Number(b.chars) || 0) - (Number(a.chars) || 0))
    .slice(0, 10)
    .sort((a, b) => a.n - b.n);
  const lines = pages.map((p) => '- ' + p.n + '. ' + p.title + ' (' + (Number(p.chars) || 0) + (zh ? ' 字符)' : ' chars)'));
  if (!lines.length) return null;
  return (zh ? '按需挑一条路径读，别从头到尾：' : 'Pick a path instead of reading all of it:') + '\n' + lines.join('\n');
}

/**
 * 代码保真：成文稿里出现的每个围栏代码块都必须能在资料包里找到（空白归一后比对）。
 * 找不到就认定该段臆造了命令，返回小节编号，调用方丢弃该段正文改用摘录回填。
 */
export function unverifiedFences(brief, packet) {
  const hay = fencesOf(packet).map(normSpace).filter(Boolean);
  const bad = new Set();
  for (const s of (brief && brief.sections) || []) {
    if (!s || !s.body) continue;
    for (const f of fencesOf(s.body)) {
      const n = normSpace(f);
      if (!n) continue;
      if (!hay.some((h) => h.includes(n) || n.includes(h))) bad.add(s.n);
    }
  }
  return [...bad];
}

// ---------------------------------------------------------------------------
// 编排
// ---------------------------------------------------------------------------

/**
 * 看目录 → 检索 → 总结。永不抛出：任何一次模型调用失败都返回 {ok:false, reason}，
 * 由 lib/api.js 回退纯摘录（必要时再走 0.6 的翻译路径）。
 * @param {{index: object, cacheRoot: string, lang?: string, getLLM?: () => any, model?: string,
 *          timeoutMs?: number, readFile?: Function, now?: () => number, hostCall?: Function,
 *          maxSectionChars?: number, maxTotalChars?: number}} opts
 * @returns {Promise<{ok: boolean, brief?: object, sources?: Array, provider?: string|null,
 *          reason?: string|null, calls: number, stages: object, plan?: object}>}
 */
export async function synthesizeBrief(opts = {}) {
  const {
    index,
    cacheRoot,
    lang = 'zh',
    getLLM,
    model = SYNTH_DEFAULTS.model,
    timeoutMs = SYNTH_DEFAULTS.timeoutMs,
    readFile,
    now = Date.now,
    hostCall = runHostCall,
    plan: planOverride,
    maxSectionChars,
    maxTotalChars,
  } = opts;
  const stages = { plan: 'heuristic', write: null, patched: 0, drifted: [], filled: [], missing: [] };
  const empty = { ok: false, calls: 0, stages, sources: [], provider: null };
  if (!index || !Array.isArray(index.pages) || !index.pages.length) return { ...empty, reason: 'no-pages' };
  const titles = sectionTitles(lang);
  let calls = 0;
  let label = null;
  const call = async (prompt, budget, tag) => {
    calls += 1;
    const r = await hostCall({ getLLM, modelHint: model, prompt, budget, purpose: 'deepwiki-brief-' + tag, timeoutMs });
    if (r && r.provider && !r.reason) label = r.provider;
    return r;
  };

  // 1) 规划：目录很便宜，先问模型要检索计划（调用方给了 plan 就跳过这一步）。
  //    宿主本身不可用（llm-unavailable / no-host-model / 模型名解析不了 / 流被打断）时
  //    立刻放弃整条管线：后面三次调用只会把同一个错误再付一遍时间。
  let plan = planOverride || heuristicPlan(index);
  if (!planOverride) {
    const pr = await call(buildPlanPrompt(index, lang), 1200, 'plan');
    if (pr.reason) return { ...empty, calls, stages, reason: pr.reason };
    const parsed = parsePlan(pr.text, index);
    if (parsed) {
      plan = parsed;
      stages.plan = 'model';
    }
  }

  // 2) 检索（本地）
  const material = await collectMaterial(index, cacheRoot, plan, { lang, maxSectionChars, maxTotalChars, readFile });
  if (!material.packet) return { ...empty, calls, reason: 'no-material', stages };

  // 3) 成文：格式崩了重试一次（更硬指令）
  let brief = null;
  let lastReason = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const wr = await call(
      buildWritePrompt(index, material.packet, lang, { strict: attempt > 0 }),
      outputBudget(material.chars, { min: 2048, max: 8192 }),
      attempt ? 'rewrite' : 'write',
    );
    if (wr.reason) {
      lastReason = wr.reason;
      break;
    }
    brief = parseBriefMarkdown(wr.text, index, { now, lang });
    if (brief) {
      stages.write = attempt ? 'retry' : 'ok';
      lastReason = null;
      break;
    }
    lastReason = 'format-invalid';
  }
  if (!brief) return { ok: false, reason: lastReason || 'format-invalid', calls, stages, sources: material.sources, provider: label };

  // 4) 缺段定向补写（一次，最多 4 段；第 7 段有本地兜底不补）
  const missing = brief.sections.filter((s) => s.n !== SECTION_COUNT && !s.body).map((s) => s.n);
  if (missing.length && missing.length <= MAX_PATCH_SECTIONS) {
    const slice = material.sections.filter((s) => missing.includes(s.n) && s.text).map((s) => '### ' + s.n + '. ' + s.title + '\n' + s.text).join('\n\n');
    if (slice) {
      const pt = await call(
        buildWritePrompt(index, slice, lang, { strict: true, missing: missing.map((n) => titles[n - 1]) }),
        outputBudget(slice.length, { min: 1024, max: 4096 }),
        'patch',
      );
      if (!pt.reason) {
        const extra = parseBriefMarkdown(pt.text, index, { now, lang, minHeads: 1 });
        if (extra) {
          for (const n of missing) {
            const got = extra.sections.find((s) => s.n === n && s.body);
            const tgt = brief.sections.find((s) => s.n === n);
            if (got && tgt) {
              tgt.body = got.body;
              stages.patched += 1;
            }
          }
        }
      }
    }
  }

  // 5) 代码保真：资料里没有的围栏代码 → 丢掉该段，交给调用方回填摘录
  stages.drifted = unverifiedFences(brief, material.packet);
  for (const n of stages.drifted) {
    const s = brief.sections.find((x) => x.n === n);
    if (s) s.body = null;
  }

  // 6) 第 7 段与一句话结论的本地兜底
  const s7 = brief.sections.find((s) => s.n === SECTION_COUNT);
  if (s7 && !s7.body) {
    s7.body = readingPathText(index, lang);
    if (s7.body) stages.filled.push(SECTION_COUNT);
  }
  if (!brief.conclusion) {
    const s1 = brief.sections.find((s) => s.n === 1);
    const line = String((s1 && s1.body) || '').split('\n').find((l) => l.trim() && !/^[#>*-]/.test(l)) || '';
    brief.conclusion = line.slice(0, 160) || null;
  }
  stages.missing = brief.sections.filter((s) => !s.body).map((s) => s.n);
  return { ok: true, brief, sources: material.sources, provider: label, reason: null, calls, stages, plan };
}

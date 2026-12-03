// test/synthesize.test.js — 0.7.0 本地提炼管线（看目录 → 检索 → 成文 → 补写 → 闸门）。
// Fully offline: the model is a fake hostCall, the cache pages are an injected readFile.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_PAGES_PER_SECTION,
  SYNTH_DEFAULTS,
  SYNTH_PROVIDERS,
  buildPlanPrompt,
  buildWritePrompt,
  collectMaterial,
  heuristicPlan,
  normalizeSynthConfig,
  parsePlan,
  rankParagraphs,
  readingPathText,
  synthesizeBrief,
  unverifiedFences,
} from '../lib/synthesize.js';

const NL = String.fromCharCode(10);
const FENCE = String.fromCharCode(96, 96, 96);

function idx(over = {}) {
  return {
    repo: 'acme/widgets',
    fetchedAt: '2026-01-18T00:00:00.000Z',
    totalChars: 900,
    pages: [
      { n: 1, title: 'Overview', file: 'pages/01.md', chars: 300 },
      { n: 2, title: 'Getting Started', file: 'pages/02.md', chars: 300 },
      { n: 3, title: 'Architecture', file: 'pages/03.md', chars: 300 },
    ],
    ...over,
  };
}

const PAGES = {
  'pages/01.md': ['# Overview', '', 'Widgets is a delivery orchestration platform for teams.', '', 'It fixes the hand-off between agents and humans.', '', '## Goals', '', 'Repeated, reviewable delivery runs.'].join(NL),
  'pages/02.md': ['# Getting Started', '', 'Clone the repo and run the installer script once.', '', FENCE + 'bash', 'git clone https://example.com/acme/widgets.git', 'cd widgets && ./start.sh', FENCE, '', 'The first account becomes the administrator.'].join(NL),
  'pages/03.md': ['# Architecture', '', 'The engine schedules runs while the API server exposes endpoints.', '', 'Workers execute steps against configured executors.'].join(NL),
};
const readFile = async (p) => {
  const rel = 'pages/' + String(p).split(/[\\/]/).pop();
  if (!PAGES[rel]) throw new Error('missing ' + rel);
  return PAGES[rel];
};

function ok7(extra = {}) {
  const sections = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, title: 's' + n, body: 'AI ' + n })).concat(Array.isArray(extra) ? [] : []);
  return { repo: 'acme/widgets', conclusion: 'AI 结论', sections, ...extra };
}

function fakeCall(replies) {
  const seen = [];
  const fn = async ({ prompt, budget, purpose, timeoutMs }) => {
    seen.push({ prompt, budget, purpose, timeoutMs });
    const r = replies[purpose] ?? replies['*'];
    if (typeof r === 'function') return r(seen.length, prompt);
    return r;
  };
  fn.seen = seen;
  return fn;
}
const PLAN_JSON = JSON.stringify({ sections: [
  { n: 1, pages: [1], terms: ['platform'] }, { n: 2, pages: [1], terms: ['goals'] },
  { n: 3, pages: [2], terms: ['install'] }, { n: 4, pages: [3], terms: ['api'] },
  { n: 5, pages: [3], terms: ['engine'] }, { n: 6, pages: [2, 1], terms: ['admin'] },
  { n: 7, pages: [], terms: [] },
] });
const WRITE_MD = ['一句话：AI 结论。', ''].concat([1, 2, 3, 4, 5, 6, 7].flatMap((n) => ['## ' + n + '. 小节' + n, '内容 ' + n + '。', ''])).join(NL);

test('normalizeSynthConfig: defaults, enum, legacy migration and hygiene', () => {
  assert.deepEqual(normalizeSynthConfig({}), SYNTH_DEFAULTS);
  assert.deepEqual(SYNTH_PROVIDERS, ['ai', 'deepl', 'off']);
  assert.equal(normalizeSynthConfig({ aiProvider: 'nope' }).provider, 'ai');
  assert.equal(normalizeSynthConfig({ aiProvider: 'off', translateProvider: 'hosted' }).provider, 'off', 'explicit wins over legacy');
  assert.equal(normalizeSynthConfig({ translateProvider: 'deepl-free' }).provider, 'deepl');
  assert.equal(normalizeSynthConfig({ translateProvider: 'auto' }).provider, 'off');
  assert.equal(normalizeSynthConfig({ translateProvider: 'hosted', translateModel: 'deepseek/deepseek-x' }).model, 'deepseek/deepseek-x');
  assert.equal(normalizeSynthConfig({ aiModel: 'not a model!' }).model, 'auto');
  assert.equal(normalizeSynthConfig({ aiModel: '  pi/gpt-4o-mini ' }).model, 'pi/gpt-4o-mini', 'a padded model name is trimmed, not rejected');
  assert.equal(normalizeSynthConfig({ aiTimeoutMs: 100 }).timeoutMs, 90000);
  assert.equal(normalizeSynthConfig({ aiTimeoutMs: 1.5 }).timeoutMs, 90000);
  assert.equal(normalizeSynthConfig({ aiTimeoutMs: 120000 }).timeoutMs, 120000);
});

test('heuristicPlan: seven sections, page caps, section 7 left empty', () => {
  const plan = heuristicPlan(idx());
  assert.equal(plan.heuristic, true);
  assert.deepEqual(plan.sections.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(plan.sections[6].pages, [], 'reading paths cost no material');
  for (const s of plan.sections) assert.ok(s.pages.length <= MAX_PAGES_PER_SECTION);
  assert.ok(plan.sections.every((s) => s.pages.every((n) => [1, 2, 3].includes(n))));
  const empty = heuristicPlan(idx({ pages: [] }));
  assert.equal(empty.sections.length, 7);
});

test('buildPlanPrompt: directory, seven titles, JSON contract', () => {
  const zh = buildPlanPrompt(idx(), 'zh');
  assert.ok(zh.includes('1. Overview'), 'pages are listed with titles and sizes');
  assert.ok(zh.includes('[300'));
  assert.ok(zh.includes('{"sections":[{"n":1'), 'the JSON shape is spelled out');
  const en = buildPlanPrompt(idx({ pages: [] }), 'en');
  assert.ok(en.includes('{"sections":[{"n":1'), 'an empty cache still gets the JSON contract');
  assert.ok(en.includes('1. '), 'the seven targets are listed');
});

test('parsePlan: keeps only usable references and rejects junk', () => {
  const good = parsePlan('here you go: ' + PLAN_JSON + ' hope that helps', idx());
  assert.equal(good.heuristic, false);
  assert.deepEqual(good.sections[2], { n: 3, pages: [2], terms: ['install'] });
  assert.equal(parsePlan('no json at all', idx()), null);
  assert.equal(parsePlan('{"sections":[]}', idx()), null, 'fewer than two usable sections is not a plan');
  const dirty = parsePlan(JSON.stringify({ sections: [
    { n: 9, pages: [1], terms: [] }, { n: 1, pages: [7, 1, 1], terms: ['ok', 'x', 'long enough term here', 'fourth one is dropped'] },
    { n: 2, pages: [2, 3], terms: ['a'] },
  ] }), idx());
  assert.equal(dirty.sections[0].pages.length, 1, 'unknown page numbers dropped, duplicates collapsed');
  assert.deepEqual(dirty.sections[0].terms, ['ok', 'long enough term here', 'fourth one is dropped'], 'one-char terms dropped, at most three kept');
  assert.equal(dirty.sections[0].n, 1, 'n=9 is out of range');
});

test('rankParagraphs: term hits first, budget respected, order stable', () => {
  const paras = ['alpha about nothing', 'beta mentions install here', 'gamma install again', 'delta long '.repeat(30)]
  const picked = rankParagraphs(paras, ['install'], 60);
  assert.ok(picked[0].includes('install'), 'the matched paragraph leads');
  assert.ok(picked.join(' ').length <= 60, 'never over the budget');
  assert.deepEqual(rankParagraphs([], ['x'], 100), []);
  assert.deepEqual(rankParagraphs(['a', 'b'], [], 100), ['a', 'b'], 'no terms keeps the original order');
});

test('collectMaterial: per-section and total caps, verbatim code, dedup sources', async () => {
  const plan = parsePlan(PLAN_JSON, idx());
  const m = await collectMaterial(idx(), 'root', plan, { readFile });
  assert.ok(m.packet.includes('### 3. '), 'each section is a labelled block');
  assert.ok(m.packet.includes('【页 2 · Getting Started】'), 'every excerpt carries its citation');
  assert.ok(m.packet.includes('cd widgets && ./start.sh'), 'the install section keeps the original command verbatim');
  assert.equal(m.packet.includes('git clone https://example.com') && m.packet.includes(FENCE + 'bash'), true);
  const blocks = m.packet.split('### ').slice(1);
  const s1 = blocks.find((b) => b.startsWith('1. '));
  const s3 = blocks.find((b) => b.startsWith('3. '));
  assert.ok(s1 && !s1.includes(FENCE), 'the positioning section gets prose only');
  assert.ok(s3 && s3.includes(FENCE + 'bash'), 'the install section carries the original fence');
  assert.deepEqual(m.sources.map((s) => s.n).sort(), [1, 2, 3]);
  assert.equal(m.truncated, false);
  const tight = await collectMaterial(idx(), 'root', plan, { readFile, maxTotalChars: 700 });
  assert.ok(tight.chars <= 700, 'the whole packet stays inside the budget');
  const tiny = await collectMaterial(idx(), 'root', plan, { readFile, maxSectionChars: 300 });
  for (const s of tiny.sections) assert.ok(!s.text || s.text.length < 1200, 'a single section cannot run away');
});

test('collectMaterial survives a corrupt cache', async () => {
  const missing = await collectMaterial(idx(), 'root', { sections: [{ n: 1, pages: [1], terms: [] }] }, { readFile: async () => { throw new Error('EIO') } });
  assert.equal(missing.packet, '');
  assert.deepEqual(missing.sources, []);
  const ghost = await collectMaterial(idx(), 'root', { sections: [{ n: 1, pages: [42], terms: [] }] }, { readFile });
  assert.equal(ghost.packet, '', 'a page number absent from the index is skipped');
});

test('buildWritePrompt: strict format contract in both languages', () => {
  const zh = buildWritePrompt(idx(), 'MATERIAL', 'zh');
  for (let n = 1; n <= 7; n++) assert.ok(zh.includes('## ' + n + '. '), 'heading ' + n);
  assert.ok(zh.includes('一句话：'), 'the one-liner line is mandated');
  assert.ok(zh.includes('文档未提及'), 'silence must be declared, not invented');
  assert.ok(zh.includes('MATERIAL'), 'the packet rides along');
  assert.ok(!zh.includes('再输出一次'), 'the retry warning only appears on retry');
  const strict = buildWritePrompt(idx(), 'M', 'zh', { strict: true, missing: ['3. 快速上手'] });
  assert.ok(strict.includes('上一次输出格式不合格'));
  assert.ok(strict.includes('这次只输出以下小节'));
  const en = buildWritePrompt(idx(), 'M', 'en');
  assert.ok(en.includes('not covered by the docs'));
  assert.ok(en.includes('Output only these sections') === false);
});

test('readingPathText: ten biggest pages in index order', () => {
  const many = idx({ pages: Array.from({ length: 14 }, (_, i) => ({ n: 14 - i, title: 'P' + (14 - i), file: 'pages/' + (14 - i) + '.md', chars: (i + 1) * 10 })) });
  const zh = readingPathText(many, 'zh');
  assert.equal(zh.split(NL).length, 11, 'one lead line + ten page lines');
  assert.equal(zh.includes('P14'), false, 'the ten biggest pages only');
  assert.ok(zh.indexOf('1. P1') < zh.indexOf('2. P2') && zh.indexOf('9. P9') < zh.indexOf('10. P10'), 'sorted back into reading order');
  assert.ok(zh.includes('按需挑一条路径读'));
  assert.ok(readingPathText(many, 'en').includes('chars)'));
  assert.equal(readingPathText(idx({ pages: [] }), 'zh'), null);
});

test('unverifiedFences: invented commands are caught, quoted ones are not', () => {
  const packet = ['### 3. x', '【页 2 · y】', FENCE + 'bash', 'cd widgets && ./start.sh', FENCE].join(NL);
  const good = { sections: [{ n: 3, body: '跑起来：' + NL + FENCE + 'bash' + NL + '  cd widgets && ./start.sh  ' + NL + FENCE }] };
  assert.deepEqual(unverifiedFences(good, packet), [], 'whitespace differences are tolerated');
  const bad = { sections: [{ n: 3, body: FENCE + 'bash' + NL + 'sudo rm -rf /var/lib/docker' + NL + FENCE }, { n: 5, body: 'no code here' }] };
  assert.deepEqual(unverifiedFences(bad, packet), [3]);
  assert.deepEqual(unverifiedFences({ sections: [] }, packet), []);
});

test('synthesizeBrief: plan from the model, seven sections, sources cited', async () => {
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: PLAN_JSON, provider: 'deepseek/deepseek-flash', reason: null },
    'deepwiki-brief-write': { text: WRITE_MD, provider: 'deepseek/deepseek-flash', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.ok, true);
  assert.equal(r.reason, null);
  assert.equal(r.calls, 2);
  assert.deepEqual(r.stages, { plan: 'model', write: 'ok', patched: 0, drifted: [], filled: [], missing: [] });
  assert.equal(r.provider, 'deepseek/deepseek-flash');
  assert.equal(r.brief.conclusion, 'AI 结论。', 'the one-liner prefix is stripped');
  assert.equal(r.brief.sections.length, 7);
  assert.ok(r.sources.length >= 1, 'the pages it read are reported back');
  assert.equal(hostCall.seen[0].purpose, 'deepwiki-brief-plan');
  assert.equal(hostCall.seen[0].budget, 1200, 'planning is a cheap call');
  assert.ok(hostCall.seen[1].budget > 1200, 'writing needs room');
  assert.ok(hostCall.seen[1].prompt.includes('### 1. '), 'the write prompt carries the retrieved material');
});

test('synthesizeBrief: an unparseable plan falls back to the heuristic, not to English', async () => {
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: 'I cannot help with that.', provider: 'p/m', reason: null },
    'deepwiki-brief-write': { text: WRITE_MD, provider: 'p/m', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.ok, true);
  assert.equal(r.stages.plan, 'heuristic');
  assert.equal(r.plan.heuristic, true);
});

test('synthesizeBrief: a malformed draft is retried once, then reported', async () => {
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: PLAN_JSON, provider: 'p/m', reason: null },
    'deepwiki-brief-write': { text: 'just prose, no headings at all', provider: 'p/m', reason: null },
    'deepwiki-brief-rewrite': { text: 'still prose', provider: 'p/m', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'format-invalid');
  assert.equal(r.calls, 3, 'plan + two write attempts');
  const second = hostCall.seen[2].prompt;
  assert.ok(second.includes('上一次输出格式不合格'), 'the retry prompt is harder');
});

test('synthesizeBrief: missing sections get one targeted patch call', async () => {
  const partial = ['一句话：AI 结论。', '', '## 1. 定位', '内容一。', '', '## 2. 理念', '内容二。', '', '## 4. 概念', '内容四。', '', '## 5. 架构', '内容五。', '', '## 6. 边界', '内容六。'].join(NL);
  const patched = ['## 3. 快速上手', 'npm install widgets', ''].join(NL);
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: PLAN_JSON, provider: 'p/m', reason: null },
    'deepwiki-brief-write': { text: partial, provider: 'p/m', reason: null },
    'deepwiki-brief-patch': { text: patched, provider: 'p/m', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.ok, true);
  assert.equal(r.stages.patched, 1);
  assert.equal(r.brief.sections[2].body, 'npm install widgets');
  assert.ok(r.calls <= 3, 'never more than three calls on the happy path');
});

test('synthesizeBrief: an invented command loses that section to the excerpt gate', async () => {
  const drift = WRITE_MD.replace('内容 3。', FENCE + 'bash' + NL + 'sudo rm -rf /var/lib/docker' + NL + FENCE);
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: PLAN_JSON, provider: 'p/m', reason: null },
    'deepwiki-brief-write': { text: drift, provider: 'p/m', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.ok, true, 'the card still ships, only the bad section is dropped');
  assert.deepEqual(r.stages.drifted, [3]);
  assert.equal(r.brief.sections[2].body, null, 'api.js refills it from the excerpt');
  assert.deepEqual(r.stages.missing, [3]);
});

test('synthesizeBrief: section 7 and the conclusion are locally backfilled', async () => {
  const noPath = ['一句话：', '', '## 1. 定位', '内容一。'].concat([2, 3, 4, 5, 6].flatMap((n) => ['', '## ' + n + '. x', '内容 ' + n])) .join(NL);
  const hostCall = fakeCall({
    'deepwiki-brief-plan': { text: PLAN_JSON, provider: 'p/m', reason: null },
    'deepwiki-brief-write': { text: noPath, provider: 'p/m', reason: null },
  });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile });
  assert.equal(r.stages.filled.includes(7), true, 'reading paths come from the index, free of charge');
  assert.ok(r.brief.sections[6].body.includes('Overview'));
  assert.ok(r.brief.conclusion, 'a card without a one-liner still gets a headline');
  assert.equal(r.calls, 2, 'the backfill costs no model call');
});

test('synthesizeBrief: early exits and host failures never throw', async () => {
  const none = await synthesizeBrief({ index: idx({ pages: [] }), cacheRoot: 'root', hostCall: fakeCall({ '*': { text: '', provider: null, reason: null } }) });
  assert.equal(none.reason, 'no-pages');
  const dead = await synthesizeBrief({ index: idx(), cacheRoot: 'root', hostCall: fakeCall({ '*': { text: '', provider: null, reason: 'llm-unavailable' } }), readFile });
  assert.equal(dead.ok, false);
  assert.equal(dead.reason, 'llm-unavailable');
  assert.equal(dead.calls, 1, 'a dead host is discovered on the plan call and abandoned');
  const blind = await synthesizeBrief({ index: idx(), cacheRoot: 'root', hostCall: fakeCall({ '*': { text: PLAN_JSON, provider: 'p/m', reason: null } }), readFile: async () => { throw new Error('EIO') } });
  assert.equal(blind.ok, false);
  assert.equal(blind.reason, 'no-material', 'a cache that yields nothing is reported, not faked');
});

test('synthesizeBrief: an explicit plan argument skips the planning call', async () => {
  const hostCall = fakeCall({ 'deepwiki-brief-write': { text: WRITE_MD, provider: 'p/m', reason: null } });
  const r = await synthesizeBrief({ index: idx(), cacheRoot: 'root', lang: 'zh', hostCall, readFile, plan: heuristicPlan(idx()) });
  assert.equal(r.calls, 1);
  assert.equal(hostCall.seen.length, 1);
  assert.equal(r.ok, true);
});

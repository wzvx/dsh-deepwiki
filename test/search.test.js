// test/search.test.js — searchPages (lib/search.js): cross-page keyword search
// over the cached wiki with AND terms, per-hit context lines and output caps.
// Disk-backed like render-page.test.js: fetchWiki with an injected fake fetchImpl
// into an fs.mkdtemp cacheRoot. No network, no global fetch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { fetchWiki } from '../lib/cache.js';
import { searchPages } from '../lib/search.js';

const REPO = 'acme/widgets';

// ---------------------------------------------------------------------------
// helpers (same canned-RPC style as render-page.test.js)
// ---------------------------------------------------------------------------

function jsonResponse(status, obj) {
  return { status, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(obj) };
}

const rpcResult = (texts, isError = false) => ({
  jsonrpc: '2.0',
  id: 1,
  result: { content: texts.map((t) => ({ type: 'text', text: t })), isError },
});

function structureBody() {
  return `Available pages for ${REPO}:\n- 1 Overview\n- 2 Quick Start`;
}

async function tempRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-deepwiki-search-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Fetch a wiki whose pages are `specs` ([{ title, body }]) into a fresh temp
 * cacheRoot via a fake fetchImpl; returns { index, root }. Page files on disk
 * hold exactly `# Page: <title>\n\n<body>` (page 1 keeps everything before its
 * boundary too, so prefix bodies start at line 1).
 */
async function fixture(t, specs) {
  const contents = specs.map((s) => `# Page: ${s.title}\n\n${s.body}`).join('\n');
  const impl = async (url, init) => {
    const req = JSON.parse(init.body);
    const name = req.params?.name;
    if (name === 'read_wiki_structure') return jsonResponse(200, rpcResult([structureBody()]));
    if (name === 'read_wiki_contents') return jsonResponse(200, rpcResult([contents]));
    throw new Error(`unexpected tool call: ${JSON.stringify(req.params)}`);
  };
  const root = await tempRoot(t);
  const index = await fetchWiki(REPO, { cacheRoot: root, fetchImpl: impl });
  return { index, root };
}

// ---------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------

test('AND semantics: only lines containing ALL terms hit', async (t) => {
  const { index, root } = await fixture(t, [
    { title: 'Overview', body: ['alpha beta here', 'only alpha', 'only beta', 'BETA another ALPHA'].join('\n') },
    { title: 'Quick Start', body: 'trailing alpha beta tail' },
  ]);

  const res = await searchPages(index, root, 'alpha beta');
  assert.equal(res.totalMatches, 3, 'two full-term lines in p1 + one in p2');
  assert.deepEqual(res.hits.map((h) => [h.n, h.line]), [[1, 3], [1, 6], [2, 3]]);
  assert.equal(res.truncated, false);
});

test('case-insensitive terms and line content', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Caps', body: 'MiXeD CaSe Line' }]);

  const lower = await searchPages(index, root, 'mixed case');
  const upper = await searchPages(index, root, 'MIXED CASE');
  assert.equal(lower.totalMatches, 1);
  assert.deepEqual(upper.hits, lower.hits, 'query case must not matter');
  // substring match, not word match: 'mix' hits 'MiXeD'
  assert.equal((await searchPages(index, root, 'mix')).totalMatches, 1);
});

test('line numbers 1-based against splitPages content; snippet is ±2 context trimmed', async (t) => {
  const body = ['L1', 'L2', 'needle here', 'L4', 'L5', 'L6'].join('\n');
  const { index, root } = await fixture(t, [{ title: 'Num', body }]);

  const res = await searchPages(index, root, 'needle');
  assert.equal(res.hits.length, 1);
  const hit = res.hits[0];
  assert.equal(hit.n, 1);
  assert.equal(hit.title, 'Num');
  assert.equal(hit.line, 5, 'boundary(1) blank(2) L1(3) L2(4) needle(5)');

  const { splitPages } = await import('../lib/cache.js');
  const pages = splitPages(`# Page: Num\n\n${body}`);
  const fileLines = pages[0].text.split(/\r?\n/);
  assert.equal(fileLines[hit.line - 1], 'needle here', 'line indexes the page text 1-based');

  assert.equal(hit.snippet, ['L1', 'L2', 'needle here', 'L4', 'L5'].join('\n'), 'lines i-2..i+2');

  // near top of file: window clamps at line 1 — the '# Page:' boundary is kept.
  const top = await searchPages(index, root, 'L1');
  assert.equal(top.hits[0].snippet, ['# Page: Num', '', 'L1', 'L2', 'needle here'].join('\n'));

  // near bottom: window clamps at the last line of the file
  const bot = await searchPages(index, root, 'L6');
  assert.equal(bot.hits[0].snippet, ['L4', 'L5', 'L6'].join('\n'));
});

test('limit stops adding hits but totalMatches keeps counting; truncated true', async (t) => {
  const body = Array.from({ length: 8 }, (_, i) => `hit line ${i}`).join('\n');
  const { index, root } = await fixture(t, [
    { title: 'P1', body },
    { title: 'P2', body: 'hit line after' },
  ]);

  const res = await searchPages(index, root, 'hit line', { limit: 3 });
  assert.equal(res.hits.length, 3);
  assert.equal(res.totalMatches, 9, 'scan-all past the hit cap: 8 in p1 + 1 in p2');
  assert.equal(res.truncated, true);
  assert.deepEqual(res.hits.map((h) => [h.n, h.line]), [[1, 3], [1, 4], [1, 5]]);
});

test('maxOutChars truncation: exact arithmetic, hit dropped whole', async (t) => {
  // One page only. File lines: 1 '# Page: Wide' (12 chars), 2 '', 3..7 the
  // 20-char runs. Snippets (i-2..i+2 joined by '\n'): L3 = 12+1+20+1+20+1+20
  // = 76; L4 = 1+20+1+20+1+20+1+20 = 84; L5 = 5*20 + 4 = 104; L6 = 83; L7 = 62.
  // Budget = snippets joined by '\n': 76 ≤ 130 fits; +1+84 → 161 > 130 → the
  // second hit is dropped whole, truncated:true, counting continues to 5.
  const body = Array.from({ length: 5 }, () => 'a'.repeat(20)).join('\n');
  const { index, root } = await fixture(t, [{ title: 'Wide', body }]);

  const res = await searchPages(index, root, 'aaa', { maxOutChars: 130 });
  assert.equal(res.hits.length, 1);
  assert.equal(res.hits[0].snippet.length, 76);
  assert.equal(res.totalMatches, 5, 'counting continues past the char cap');
  assert.equal(res.truncated, true);

  // budget 161 = 76 + '\n' + 84 exactly → two snippets fit, third (104) does not
  const two = await searchPages(index, root, 'aaa', { maxOutChars: 161 });
  assert.equal(two.hits.length, 2);
  assert.equal(two.totalMatches, 5);
  assert.equal(two.truncated, true);

  // budget below one snippet → zero hits emitted, still truncated
  const none = await searchPages(index, root, 'aaa', { maxOutChars: 10 });
  assert.deepEqual(none.hits, []);
  assert.equal(none.totalMatches, 5);
  assert.equal(none.truncated, true);
});

test('maxOutChars stops adding hits at the first overflow; counting continues', async (t) => {
  // Single page, body [a x4], a = 'a'.repeat(20). File lines: 1 '# Page: Edge'
  // (12 chars), 2 '', 3..6 the runs. Snippets (i-2..i+2): L3 = 12+1+20+1+20+
  // 1+20 = 76; L4 = 1+20+1+20+1+20+1+20 = 84; L5 = 83; L6 = 62.
  // Brief contract: "stop adding hits ... when joined output length hits
  // maxOutChars". The FIRST snippet that would overflow ends hit emission for
  // the whole scan (prefix-contiguous hits); totalMatches keeps counting every
  // remaining match on every page. Cap 139: L3(76) fits, L4(76+1+84=161)
  // overflows → hits stop at [76] even though L6(76+1+62=139) would fit;
  // totalMatches still 4. Cap 161 → [76,84]; cap 245 → [76,84,83]; cap 308 →
  // all four, not truncated.
  const A = 'a'.repeat(20);
  const { index, root } = await fixture(t, [{ title: 'Edge', body: [A, A, A, A].join('\n') }]);

  const tight = await searchPages(index, root, 'aaa', { maxOutChars: 139 });
  assert.deepEqual(tight.hits.map((h) => h.snippet.length), [76], 'first overflow stops adding hits');
  assert.equal(tight.totalMatches, 4, 'counting continues past the char cap');
  assert.equal(tight.truncated, true);

  const two = await searchPages(index, root, 'aaa', { maxOutChars: 161 });
  assert.deepEqual(two.hits.map((h) => h.snippet.length), [76, 84]);
  assert.equal(two.totalMatches, 4);
  assert.equal(two.truncated, true);

  const three = await searchPages(index, root, 'aaa', { maxOutChars: 245 });
  assert.deepEqual(three.hits.map((h) => h.snippet.length), [76, 84, 83]);
  assert.equal(three.totalMatches, 4);
  assert.equal(three.truncated, true);

  // full headroom: all four snippets (cumBudget 308) fit → not truncated
  const all = await searchPages(index, root, 'aaa', { maxOutChars: 308 });
  assert.equal(all.hits.length, 4);
  assert.equal(all.totalMatches, 4);
  assert.equal(all.truncated, false);
});

test('no-hit query → empty array, totalMatches 0, truncated false', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Quiet', body: 'nothing to see' }]);

  const res = await searchPages(index, root, 'zzz missing');
  assert.deepEqual(res.hits, []);
  assert.equal(res.totalMatches, 0);
  assert.equal(res.truncated, false);
});

test('blank / whitespace-only query matches nothing', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Blank', body: 'some text here' }]);

  for (const q of ['', '   ', '\t\n ']) {
    const res = await searchPages(index, root, q);
    assert.deepEqual(res.hits, [], `query ${JSON.stringify(q)} → no hits`);
    assert.equal(res.totalMatches, 0);
    assert.equal(res.truncated, false);
  }
});

test('CRLF files: \r stripped, lines numbered like LF; tabs preserved inside lines', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Dos', body: 'first\r\nsecond TAB\tline\r\nthird' }]);

  const res = await searchPages(index, root, 'tab line');
  assert.equal(res.totalMatches, 1);
  assert.equal(res.hits[0].line, 4, 'boundary(1) blank(2) first(3) second(4)');
  assert.ok(!res.hits[0].snippet.includes('\r'), 'no stray carriage returns');
  assert.match(res.hits[0].snippet, /second TAB\tline/, 'interior tab kept');
});

test('page file missing from disk is skipped without throwing', async (t) => {
  const { index, root } = await fixture(t, [
    { title: 'Alive', body: 'searchable term' },
    { title: 'Doomed', body: 'searchable term' },
  ]);
  await fs.rm(path.join(root, 'acme__widgets', index.pages[1].file));

  const res = await searchPages(index, root, 'searchable');
  assert.equal(res.totalMatches, 1);
  assert.equal(res.hits.length, 1);
  assert.equal(res.hits[0].n, 1);
});

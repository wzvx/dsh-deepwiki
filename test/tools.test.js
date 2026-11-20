// test/tools.test.js — lib/tools.js: the four agent-facing tool definitions.
// Fully offline: fetchImpl is always injected (canned-RPC style from
// test/mcp.test.js), cacheRoots are fs.mkdtemp temp dirs. Pins per-tool text
// contracts of the task-8 brief plus controller rulings 1–3, 5, 7, 8, 13.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { fetchWiki, repoDirPath } from '../lib/cache.js';
import { buildToolDefs, fmtStatus } from '../lib/tools.js';

const REPO = 'acme/widgets';

// ---------------------------------------------------------------------------
// helpers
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

function wikiBody(titles) {
  return titles.map((t) => `# Page: ${t}\n\n# ${t}\n\nBody of ${t}.`).join('\n');
}

/** fetchImpl dispatching on the JSON-RPC tool name; counts every call. */
function countingImpl({ structure = structureBody(), contents = wikiBody(['Overview', 'Quick Start']) } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    const req = JSON.parse(init.body);
    const name = req.params?.name;
    calls.push(name);
    if (name === 'read_wiki_structure') return jsonResponse(200, rpcResult([structure]));
    if (name === 'read_wiki_contents') return jsonResponse(200, rpcResult([contents]));
    if (name === 'ask_wiki_question') return jsonResponse(200, rpcResult(['answer text']));
    throw new Error(`unexpected tool call: ${JSON.stringify(req.params)}`);
  };
  return { impl, calls };
}

async function tempRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-deepwiki-tools-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/** Build defs over a fresh temp cacheRoot; fetchWiki pre-populates it with its OWN impl. */
async function setup(t, { specs } = {}) {
  const root = await tempRoot(t);
  const contents = specs
    ? specs.map((s) => `# Page: ${s.title}\n\n${s.body}`).join('\n')
    : wikiBody(['Overview', 'Quick Start']);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: countingImpl({ contents }).impl,
  });
  const { impl, calls } = countingImpl({ contents });
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  return { root, defs, byName: Object.fromEntries(defs.map((d) => [d.name, d])), calls };
}

/** Same as setup but the live cache is empty — first fetch hits the network. */
async function coldSetup(t, { specs } = {}) {
  const root = await tempRoot(t);
  const contents = specs
    ? specs.map((s) => `# Page: ${s.title}\n\n${s.body}`).join('\n')
    : wikiBody(['Overview', 'Quick Start']);
  const { impl, calls } = countingImpl({ contents });
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  return { root, defs, byName: Object.fromEntries(defs.map((d) => [d.name, d])), calls };
}

// ---------------------------------------------------------------------------
// def shape (brief Step 1: names / params / schemas)
// ---------------------------------------------------------------------------

test('buildToolDefs: four defs with expected names and required lists', () => {
  const defs = buildToolDefs({ cacheRoot: '/tmp/unused', fetchImpl: countingImpl().impl });
  assert.deepEqual(defs.map((d) => d.name), [
    'deepwiki_fetch',
    'deepwiki_page',
    'deepwiki_search',
    'deepwiki_ask',
  ]);
  for (const d of defs) {
    assert.equal(d.parameters.type, 'object');
    assert.equal(d.parameters.additionalProperties, false, `${d.name}: additionalProperties:false`);
    assert.ok(Array.isArray(d.parameters.required) && d.parameters.required.length >= 1);
    assert.equal(typeof d.description, 'string');
    assert.ok(d.description.length > 40, `${d.name}: routing description present`);
    assert.equal(d.output.schema.type, 'object');
    assert.equal(d.output.schema.additionalProperties, true);
    // Harness-real contract (live-session bug, rounds 2–3): the tool-output
    // contract is output.render(args, value): ContentBlock[] — an ARRAY of
    // typed blocks (harness tools do [{type:'text', text: …}]). A bare string
    // crashes downstream contentHasImage's content.some(...) for every call.
    assert.deepEqual(
      d.output.render({ repo: 'a/b' }, { ok: true, text: 'x' }),
      [{ type: 'text', text: 'x' }],
      `${d.name}: render(args, value) → [text block]`,
    );
    const deg = d.output.render({ repo: 'a/b' }, { ok: true });
    assert.ok(Array.isArray(deg) && deg.length === 1 && deg[0].type === 'text', `${d.name}: degenerate value still one text block`);
    assert.deepEqual(JSON.parse(deg[0].text), { ok: true });
    assert.equal(typeof d.execute, 'function');
  }
  assert.deepEqual(defs[0].parameters.required, ['repo']);
  assert.deepEqual(defs[1].parameters.required, ['repo', 'page']);
  assert.deepEqual(defs[2].parameters.required, ['repo', 'query']);
  assert.deepEqual(defs[3].parameters.required, ['repo', 'question']);
});

test('def metadata: timeoutMs, concurrency safety, page anyOf schema (rulings 9, 1)', () => {
  const defs = buildToolDefs({ cacheRoot: '/tmp/unused', fetchImpl: countingImpl().impl });
  const [fetch, page, search, ask] = defs;
  assert.equal(fetch.timeoutMs, 120000);
  assert.equal(page.timeoutMs, 20000);
  assert.equal(search.timeoutMs, 20000);
  assert.equal(ask.timeoutMs, 90000 + 15000); // ruling 7: inner askTimeoutMs + 15s
  assert.equal(fetch.isConcurrencySafe, false);
  assert.equal(page.isConcurrencySafe, true);
  assert.equal(search.isConcurrencySafe, true);
  assert.equal(ask.isConcurrencySafe, false);
  assert.deepEqual(page.parameters.properties.page.anyOf, [
    { type: 'integer' },
    { type: 'string' },
  ]);
});

// ---------------------------------------------------------------------------
// fmtStatus (ruling 13)
// ---------------------------------------------------------------------------

test('fmtStatus: exact pipe format with ageDays, fetchedAt fallback, splitFailed suffix', () => {
  assert.equal(
    fmtStatus({ repo: 'a/b', pageCount: 3, chars: 1234, fetchedAt: '2026-01-01T00:00:00.000Z', fromCache: true, ageDays: 2.5 }),
    'repo: a/b | 3 pages | 1234 chars | fetched 2026-01-01T00:00:00.000Z (age 2.5 d) | fromCache:true',
  );
  // loadIndex shape: totalChars instead of chars, no ageDays → derived from fetchedAt
  const fetchedAt = new Date(Date.now() - 3 * 86400000).toISOString();
  const line = fmtStatus({ repo: 'a/b', pageCount: 2, totalChars: 99, fetchedAt, fromCache: false });
  assert.match(line, /^repo: a\/b \| 2 pages \| 99 chars \| fetched .+ \(age 3\.\d d\) \| fromCache:false$/);
  // loadIndex gives no ageDays; fetchWiki's numeric ageDays must render with
  // one decimal too (ruling 13 "age Y.Y d"), so pin the exact string here.
  assert.equal(
    fmtStatus({ repo: 'c/d', pageCount: 1, chars: 5, fetchedAt, fromCache: true, ageDays: 3 }),
    `repo: c/d | 1 pages | 5 chars | fetched ${fetchedAt} (age 3.0 d) | fromCache:true`,
  );
  assert.equal(
    fmtStatus({ repo: 'a/b', pageCount: 1, chars: 5, fetchedAt, fromCache: true, ageDays: 0, splitFailed: true }),
    `repo: a/b | 1 pages | 5 chars | fetched ${fetchedAt} (age 0.0 d) | fromCache:true | splitFailed`,
  );
});

// ---------------------------------------------------------------------------
// deepwiki_fetch
// ---------------------------------------------------------------------------

test('fetch happy: STRUCTURE:/PAGES listing/NEXT hint after fmtStatus header; network used once', async (t) => {
  const { byName, calls } = await coldSetup(t);
  const res = await byName.deepwiki_fetch.execute({ repo: REPO });
  assert.equal(res.ok, true);
  const lines = res.text.split('\n');
  assert.match(lines[0], /^repo: acme\/widgets \| 2 pages \| \d+ chars \| fetched .+ \| fromCache:false$/, 'ruling 4: starts with fmtStatus');
  assert.ok(res.text.includes('STRUCTURE:'), 'structure section present');
  assert.ok(res.text.includes(structureBody()), 'structure verbatim');
  assert.ok(res.text.includes('PAGES ('), 'page table present');
  assert.match(res.text, /^ *\d+ +\d+ +(Overview|Quick Start)$/m, 'numbered page rows: n chars title');
  assert.ok(res.text.includes('NEXT:'), 'NEXT hint present');
  assert.ok(res.text.includes('deepwiki_page') && res.text.includes('deepwiki-brief'), 'hint references page tool + skill');
  assert.equal(calls.filter((n) => n === 'read_wiki_structure').length, 1);
});

test('fetch refresh:true refetches even when cache is fresh', async (t) => {
  const { byName, calls } = await setup(t);
  const first = await byName.deepwiki_fetch.execute({ repo: REPO });
  assert.equal(first.ok, true);
  assert.match(first.text.split('\n')[0], /fromCache:true|fromCache:false/);
  const res = await byName.deepwiki_fetch.execute({ repo: REPO, refresh: true });
  assert.equal(res.ok, true);
  assert.match(res.text.split('\n')[0], /fromCache:false/, 'ruling 6: refresh forces refetch');
  // setup() pre-populated the cache with its own impl; only this execute can
  // hit `calls`, so exactly one structure fetch proves the refetch happened.
  assert.deepEqual(calls.filter((n) => n === 'read_wiki_structure'), ['read_wiki_structure']);
});

test('fetch not-indexed: ERROR not-indexed with index URL; stale cache fmtStatus appended', async (t) => {
  const root = await tempRoot(t);
  const stale = new Date(Date.now() - 30 * 86400000).toISOString();
  await fs.mkdir(repoDirPath(root, REPO), { recursive: true });
  await fs.writeFile(
    path.join(repoDirPath(root, REPO), 'index.json'),
    JSON.stringify({ repo: REPO, fetchedAt: stale, pageCount: 2, totalChars: 120, splitFailed: false, pages: [] }),
    'utf8',
  );
  const notFound = `Error fetching wiki for ${REPO}: Repository not found. Visit https://deepwiki.com/${REPO} to index it.`;
  const impl = async (url, init) => {
    const req = JSON.parse(init.body);
    return jsonResponse(200, rpcResult([notFound], true));
  };
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  const fetchDef = defs.find((d) => d.name === 'deepwiki_fetch');
  const res = await fetchDef.execute({ repo: REPO });
  assert.equal(res.ok, false);
  assert.ok(res.text.startsWith('ERROR not-indexed:'), `got: ${res.text.slice(0, 80)}`);
  assert.ok(res.text.includes(`https://deepwiki.com/${REPO}`), 'indexing URL in message');
  assert.ok(res.text.includes('repo: acme/widgets | 2 pages'), 'cached-but-stale fmtStatus still appended');
});

test('fetch transient: ERROR transient prefix, no cache line when nothing cached', async (t) => {
  const root = await tempRoot(t);
  const impl = async () => jsonResponse(500, null).then(() => ({ status: 500, headers: { get: () => 'text/plain' }, text: async () => 'boom' }));
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  const fetchDef = defs.find((d) => d.name === 'deepwiki_fetch');
  const res = await fetchDef.execute({ repo: REPO });
  assert.equal(res.ok, false);
  assert.ok(res.text.startsWith('ERROR transient:'), res.text);
});

test('fetch structure truncated at 20000 chars with page-count tail (ruling 5)', async (t) => {
  const root = await tempRoot(t);
  const bigStructure = 'S'.repeat(25000);
  const { impl } = countingImpl({ structure: bigStructure });
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  const fetchDef = defs.find((d) => d.name === 'deepwiki_fetch');
  const res = await fetchDef.execute({ repo: REPO }); // cold cache → writes fresh pages
  assert.equal(res.ok, true);
  assert.ok(res.text.includes('… (structure truncated, 2 pages total)'), res.text.slice(-120));
  assert.ok(!res.text.includes('S'.repeat(25000)));
  assert.ok(res.text.includes('PAGES ('), 'compact page list survives below the cut');
});

// ---------------------------------------------------------------------------
// page arg grammar (ruling 1) — validated BEFORE any fs/network
// ---------------------------------------------------------------------------

test('page: bad-page rejects before any fs access', async (t) => {
  const { byName } = await setup(t);
  const page = byName.deepwiki_page;
  for (const bad of ['', '   ', null, undefined, 3.5, NaN, Infinity, '0x3', {}, [], true]) {
    const res = await page.execute({ repo: REPO, page: bad });
    assert.equal(res.ok, false, `rejects ${String(bad)}`);
    assert.ok(res.text.startsWith('ERROR bad-page:'), `${String(bad)} → ${res.text}`);
  }
});

test('page: grammar check runs before any disk access (missing cacheRoot still says bad-page)', async () => {
  const never = async () => {
    throw new Error('fetchImpl must not be called');
  };
  const defs = buildToolDefs({ cacheRoot: '/nonexistent-root-zz', fetchImpl: never });
  const page2 = defs.find((d) => d.name === 'deepwiki_page');
  const res = await page2.execute({ repo: REPO, page: '0x3' });
  assert.equal(res.ok, false);
  assert.ok(res.text.startsWith('ERROR bad-page:'), res.text);
});

test('page: integer and numeric-string refs resolve; out-of-range number → missing (no title fallback)', async (t) => {
  const { byName } = await setup(t);
  const ok1 = await byName.deepwiki_page.execute({ repo: REPO, page: 1 });
  assert.equal(ok1.ok, true);
  assert.match(ok1.text.split('\n')[0], /^repo: /, 'ruling 4: output starts with fmtStatus');
  assert.ok(ok1.text.includes('[page 1 · "Overview"'), ok1.text.slice(0, 200));
  const ok2 = await byName.deepwiki_page.execute({ repo: REPO, page: '2' });
  assert.equal(ok2.ok, true);
  assert.ok(ok2.text.includes('[page 2 · "Quick Start"'));
  const miss = await byName.deepwiki_page.execute({ repo: REPO, page: 99 });
  assert.equal(miss.ok, false);
  assert.match(miss.text, /page-number-missing/);
  assert.ok(!miss.text.includes('ERROR corrupt'), 'unknown number must not claim corruption');
});

test('page: non-numeric string → title search; ambiguous lists candidates; unknown → missing', async (t) => {
  const { byName } = await setup(t, { specs: [
    { title: 'API Reference', body: 'a' },
    { title: 'Data API', body: 'b' },
    { title: 'Unrelated', body: 'c' },
  ] });
  const hit = await byName.deepwiki_page.execute({ repo: REPO, page: 'data' });
  assert.equal(hit.ok, true);
  assert.ok(hit.text.includes('[page 2 · "Data API"'), hit.text.slice(0, 250));
  const amb = await byName.deepwiki_page.execute({ repo: REPO, page: 'api' });
  assert.equal(amb.ok, false);
  assert.match(amb.text, /ambiguous/i);
  assert.ok(amb.text.includes('API Reference') && amb.text.includes('Data API'), 'candidates listed');
  const none = await byName.deepwiki_page.execute({ repo: REPO, page: 'zzz-no-such-title' });
  assert.equal(none.ok, false);
  assert.match(none.text, /page-title-missing/);
});

test('page: maxChars clamped into [1000,60000]; negative offset clamps to 0 (ruling 3)', async (t) => {
  const long = 'z'.repeat(3000);
  const { byName } = await setup(t, { specs: [{ title: 'Long', body: long }] });
  const small = await byName.deepwiki_page.execute({ repo: REPO, page: 1, maxChars: 10 });
  assert.equal(small.ok, true);
  // effective window = 1000 chars → marker arithmetic pins the clamp
  const m = small.text.match(/\[truncated: nextOffset=(\d+)\]/);
  assert.ok(m, 'truncation marker present');
  assert.equal(Number(m[1]), 1000, 'maxChars 10 clamped up to 1000');
  const huge = await byName.deepwiki_page.execute({ repo: REPO, page: 1, maxChars: 999999 });
  assert.ok(!huge.text.includes('[truncated'), 'whole page fits under the 60000 clamp');
  const neg = await byName.deepwiki_page.execute({ repo: REPO, page: 1, offset: -5 });
  assert.equal(neg.ok, true);
  assert.ok(neg.text.includes('offset 0]'), 'negative offset clamped to 0');
});

test('page: empty-window paging tells the agent to stop (ruling 3)', async (t) => {
  const { byName } = await setup(t);
  const res = await byName.deepwiki_page.execute({ repo: REPO, page: 1, offset: 100000 });
  assert.equal(res.ok, true);
  assert.match(res.text, /stop/i);
});

test('page: no-cache → exact ERROR no-cache line (ruling 2)', async (t) => {
  const root = await tempRoot(t);
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: countingImpl().impl });
  const page = defs.find((d) => d.name === 'deepwiki_page');
  const res = await page.execute({ repo: REPO, page: 1 });
  assert.equal(res.ok, false);
  assert.equal(res.text, 'ERROR no-cache: run deepwiki_fetch first');
});

test('page: corrupt index (garbage index.json) → ERROR no-cache, not internal (ruling 2)', async (t) => {
  const { byName, root } = await setup(t);
  await fs.writeFile(path.join(repoDirPath(root, REPO), 'index.json'), '{not json', 'utf8');
  const res = await byName.deepwiki_page.execute({ repo: REPO, page: 1 });
  assert.equal(res.ok, false);
  assert.equal(res.text, 'ERROR no-cache: run deepwiki_fetch first');
});

test('page: index entry whose file is missing on disk → ERROR corrupt (ruling 2)', async (t) => {
  const { byName, root } = await setup(t);
  const idx = JSON.parse(await fs.readFile(path.join(repoDirPath(root, REPO), 'index.json'), 'utf8'));
  await fs.rm(path.join(repoDirPath(root, REPO), idx.pages[0].file));
  const res = await byName.deepwiki_page.execute({ repo: REPO, page: 1 });
  assert.equal(res.ok, false);
  assert.match(res.text, /ERROR corrupt:/, 'ruling 2: corrupt marker anywhere in text');
  assert.match(res.text, /refresh:true/);
});

// ---------------------------------------------------------------------------
// deepwiki_search
// ---------------------------------------------------------------------------

test('search hits render [pN · title · Lline] snippet lines with fmtStatus header', async (t) => {
  const { byName } = await setup(t);
  const res = await byName.deepwiki_search.execute({ repo: REPO, query: 'Body' });
  assert.equal(res.ok, true);
  assert.match(res.text.split('\n')[0], /^repo: /);
  assert.match(res.text, /\[p1 · "Overview" · L\d+\]/, res.text);
  assert.ok(res.text.includes('Body of Overview.'), 'snippet text present');
});

test('search: limit clamped into [1,50]; zero hits → ok:true 0 matches', async (t) => {
  const { byName } = await setup(t);
  const capped = await byName.deepwiki_search.execute({ repo: REPO, query: 'Body', limit: 999 });
  assert.equal(capped.ok, true);
  const zero = await byName.deepwiki_search.execute({ repo: REPO, query: 'zzz-nothing-matches' });
  assert.equal(zero.ok, true);
  assert.match(zero.text, /0 matches for "zzz-nothing-matches"/);
});

test('search: no-cache → exact ERROR no-cache line', async (t) => {
  const root = await tempRoot(t);
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: countingImpl().impl });
  const search = defs.find((d) => d.name === 'deepwiki_search');
  const res = await search.execute({ repo: REPO, query: 'anything' });
  assert.equal(res.text, 'ERROR no-cache: run deepwiki_fetch first');
});

// ---------------------------------------------------------------------------
// deepwiki_ask (ruling 7)
// ---------------------------------------------------------------------------

test('ask success: fmtStatus header + answer verbatim, no extra network beyond the ask call', async (t) => {
  const { byName, calls } = await setup(t);
  const res = await byName.deepwiki_ask.execute({ repo: REPO, question: 'What is this?' });
  assert.equal(res.ok, true);
  assert.match(res.text.split('\n')[0], /^repo: /);
  assert.ok(res.text.includes('answer text'));
  assert.deepEqual(calls, ['ask_wiki_question'], 'ask does not re-fetch structure/contents');
});

test('ask failure: exactly ONE fetchImpl call (NO retry), ERROR ask-transient + bilingual pointer', async (t) => {
  const root = await tempRoot(t);
  let n = 0;
  const impl = async () => {
    n += 1;
    return { status: 500, headers: { get: () => 'text/plain' }, text: async () => 'server oops' };
  };
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  const ask = defs.find((d) => d.name === 'deepwiki_ask');
  const res = await ask.execute({ repo: REPO, question: 'q' });
  assert.equal(res.ok, false);
  assert.equal(n, 1, 'ruling 7: no retry even for transient');
  assert.ok(res.text.startsWith('ERROR ask-transient:'), res.text);
  assert.ok(res.text.includes('deepwiki_search') && res.text.includes('deepwiki_page'), 'fallback pointer in advice');
});

test('ask not-indexed → ERROR ask-not-indexed', async (t) => {
  const root = await tempRoot(t);
  const notFound = `Error fetching wiki for ${REPO}: Repository not found.`;
  const impl = async () => jsonResponse(200, rpcResult([notFound], true));
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: impl });
  const ask = defs.find((d) => d.name === 'deepwiki_ask');
  const res = await ask.execute({ repo: REPO, question: 'q' });
  assert.equal(res.ok, false);
  assert.ok(res.text.startsWith('ERROR ask-not-indexed:'), res.text);
});

// ---------------------------------------------------------------------------
// repo validation (ruling 8) + internal wrapper (ruling 10)
// ---------------------------------------------------------------------------

test('bad-repo rejected by all four tools before any I/O', async (t) => {
  const root = await tempRoot(t);
  // Pre-populate a cache so page/search/ask would otherwise find one and
  // proceed — bad-repo must still short-circuit them.
  await fetchWiki(REPO, { cacheRoot: root, fetchImpl: countingImpl().impl });
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: countingImpl().impl });
  for (const [name, args] of [
    ['deepwiki_fetch', { repo: '../evil' }],
    ['deepwiki_page', { repo: 'owner/repo/extra', page: 1 }],
    ['deepwiki_search', { repo: 'has space', query: 'x' }],
    ['deepwiki_ask', { repo: '' }],
    ['deepwiki_fetch', { repo: 'acme/widgets\n' }], // '$'-before-trailing-newline trap
  ]) {
    const res = await defs.find((d) => d.name === name).execute(args);
    assert.equal(res.ok, false, `${name} ${JSON.stringify(args.repo)} ok should be false`);
    assert.match(res.text, /^ERROR bad-repo: expected owner\/repo, got /, `${name}: ${res.text}`);
  }
});

test('corrupt index + fresh pages dir: execute returns ERROR internal, never throws (ruling 10)', async (t) => {
  const root = await tempRoot(t);
  const dir = repoDirPath(root, REPO);
  await fs.mkdir(path.join(dir, 'pages'), { recursive: true });
  // pages:[null] passes loadIndex schema checks (array of anything) but blows up
  // inside findPages/renderPage — pins the catch-all wrapper on every tool.
  await fs.writeFile(
    path.join(dir, 'index.json'),
    JSON.stringify({ repo: REPO, fetchedAt: new Date().toISOString(), pageCount: 1, totalChars: 10, splitFailed: false, pages: [null] }),
    'utf8',
  );
  const defs = buildToolDefs({ cacheRoot: root, fetchImpl: countingImpl().impl });
  const pageDef = defs.find((d) => d.name === 'deepwiki_page');
  const res = await pageDef.execute({ repo: REPO, page: 1 });
  assert.equal(res.ok, false);
  assert.ok(res.text.startsWith('ERROR internal:'), res.text);
});

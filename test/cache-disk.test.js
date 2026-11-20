// test/cache-disk.test.js — disk layer of lib/cache.js (fetchWiki, loadIndex, repoDirPath).
// No network: fetchImpl is the only seam and is always injected. Temp cacheRoots via
// fs.mkdtemp; freshness controlled by pre-writing index.json with an old fetchedAt.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { McpError } from '../lib/mcp.js';
import { repoDirName, repoDirPath, loadIndex, fetchWiki } from '../lib/cache.js';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const REPO = 'acme/widgets';

/** Canned Response shaped exactly as lib/mcp.js callTool consumes it. */
function jsonResponse(status, obj) {
  return { status, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(obj) };
}

const rpcResult = (texts, isError = false) => ({
  jsonrpc: '2.0',
  id: 1,
  result: { content: texts.map((t) => ({ type: 'text', text: t })), isError },
});

function wikiBody(titles, marker = '') {
  return titles
    .map((t) => `# Page: ${t}\n\n# ${t}${marker}\n\nBody of ${t}.`)
    .join('\n');
}

function structureBody() {
  return `Available pages for ${REPO}:\n- 1 Overview\n- 2 Quick Start`;
}

async function tempRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-deepwiki-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/** fetchImpl dispatching on the JSON-RPC tool name in the request body. */
function implFor({ structure, contents }) {
  return async (url, init) => {
    const req = JSON.parse(init.body);
    const name = req.params?.name;
    if (name === 'read_wiki_structure') return jsonResponse(200, rpcResult([structure]));
    if (name === 'read_wiki_contents') return jsonResponse(200, rpcResult([contents]));
    throw new Error(`unexpected tool call: ${JSON.stringify(req.params)}`);
  };
}

const neverFetch = async () => {
  throw new Error('fetchImpl must not be called on the fresh-cache path');
};

async function expectMcpError(fn, kind) {
  const err = await fn().then(() => null, (e) => e);
  assert.ok(err instanceof McpError, `expected McpError, got ${err}`);
  assert.equal(err.kind, kind, `expected kind ${kind}, got ${err.kind}: ${err.message}`);
  return err;
}

async function readIndex(root, repo = REPO) {
  const file = path.join(repoDirPath(root, repo), 'index.json');
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function writeStaleIndex(root, repo = REPO) {
  const dir = repoDirPath(root, repo);
  await fs.mkdir(dir, { recursive: true });
  const stale = new Date(Date.now() - 30 * 86400000).toISOString();
  await fs.writeFile(
    path.join(dir, 'index.json'),
    JSON.stringify({ repo, fetchedAt: stale, pageCount: 0, totalChars: 0, splitFailed: false, pages: [] }),
    'utf8',
  );
  return dir;
}

// ---------------------------------------------------------------------------
// repoDirPath
// ---------------------------------------------------------------------------

test('repoDirPath: joins cacheRoot and repoDirName with platform separator', () => {
  assert.equal(repoDirPath('/tmp/cache', 'a/b'), path.join('/tmp/cache', 'a__b'));
  assert.throws(() => repoDirPath('/tmp/cache', '..\\evil'), /invalid repo/);
});

// ---------------------------------------------------------------------------
// fetchWiki — first fetch writes expected layout
// ---------------------------------------------------------------------------

test('fetchWiki: first fetch writes structure.txt, index.json, pages/NN-slug.md and returns metadata', async (t) => {
  const root = await tempRoot(t);
  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });

  assert.equal(res.repo, REPO);
  assert.equal(res.fromCache, false);
  assert.equal(res.fresh, true);
  assert.equal(res.structure, structureBody());
  assert.equal(res.pageCount, 2);
  assert.equal(res.splitFailed, false);
  assert.ok(Number.isFinite(Date.parse(res.fetchedAt)), 'fetchedAt is an ISO string');
  assert.equal(res.ageDays, 0);
  assert.deepEqual(
    res.pages.map((p) => p.file),
    ['pages/01-overview.md', 'pages/02-quick-start.md'],
  );
  assert.deepEqual(res.pages.map((p) => p.n), [1, 2]);
  assert.deepEqual(res.pages.map((p) => p.title), ['Overview', 'Quick Start']);
  assert.equal(res.totalChars, res.pages.reduce((a, p) => a + p.chars, 0));

  const dir = repoDirPath(root, REPO);
  assert.equal(await fs.readFile(path.join(dir, 'structure.txt'), 'utf8'), structureBody());
  const idx = await readIndex(root);
  assert.deepEqual(Object.keys(idx).sort(), ['fetchedAt', 'pageCount', 'pages', 'repo', 'splitFailed', 'totalChars']);
  assert.equal(idx.repo, REPO);
  assert.equal(idx.pageCount, 2);
  assert.deepEqual(
    idx.pages.map((p) => [p.n, p.title, p.file, p.chars]),
    res.pages.map((p) => [p.n, p.title, p.file, p.chars]),
  );
  // page files exist and are non-empty
  for (const p of res.pages) {
    const text = await fs.readFile(path.join(dir, p.file), 'utf8');
    assert.ok(text.length === p.chars && text.includes(p.title), `${p.file} content matches index entry`);
  }
  // no tmp remnants
  const entries = await fs.readdir(root);
  assert.deepEqual(entries.filter((e) => e.includes('.tmp-')), []);
});

test('fetchWiki: page numbers beyond 99 pad naturally to 3 chars', async (t) => {
  const root = await tempRoot(t);
  const titles = Array.from({ length: 100 }, (_, i) => `Page ${i + 1}`);
  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(titles) }),
  });
  assert.equal(res.pages[99].file, 'pages/100-page-100.md');
  assert.equal(res.pages[0].file, 'pages/01-page-1.md');
});

test('fetchWiki: splitFailed=true when contents has no # Page: boundary but is non-empty', async (t) => {
  const root = await tempRoot(t);
  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: 'just one blob of text without markers' }),
  });
  assert.equal(res.splitFailed, true);
  assert.equal(res.pageCount, 1);
  assert.equal(res.pages[0].title, 'Full Wiki');
  assert.equal(res.pages[0].file, 'pages/01-full-wiki.md');
  const idx = await readIndex(root);
  assert.equal(idx.splitFailed, true);
});

// ---------------------------------------------------------------------------
// fetchWiki — fresh cache short-circuit
// ---------------------------------------------------------------------------

test('fetchWiki: fresh cache returns fromCache:true without calling fetchImpl at all', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });

  const res = await fetchWiki(REPO, { cacheRoot: root, fetchImpl: neverFetch });
  assert.equal(res.fromCache, true);
  assert.equal(res.fresh, true);
  assert.equal(res.structure, structureBody());
  assert.equal(res.pageCount, 2);
  assert.equal(res.splitFailed, false);
  assert.equal(res.ageDays, 0);
  assert.deepEqual(res.pages.map((p) => p.file), ['pages/01-overview.md', 'pages/02-quick-start.md']);
});

test('fetchWiki: refresh:true refetches even when the cache is fresh', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });

  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    refresh: true,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Deep Dive']) }),
  });
  assert.equal(res.fromCache, false);
  assert.deepEqual(res.pages.map((p) => p.title), ['Overview', 'Deep Dive']);
});

test('fetchWiki: stale index (old fetchedAt) triggers refetch without refresh flag', async (t) => {
  const root = await tempRoot(t);
  await writeStaleIndex(root);

  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview']) }),
  });
  assert.equal(res.fromCache, false);
  assert.equal(res.fresh, true);
});

test('fetchWiki: fresh index but missing structure.txt falls through to refetch', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview']) }),
  });
  await fs.rm(path.join(repoDirPath(root, REPO), 'structure.txt'));

  let called = 0;
  const counting = async (...args) => {
    called += 1;
    return implFor({ structure: structureBody(), contents: wikiBody(['Overview repaired']) })(...args);
  };
  const res = await fetchWiki(REPO, { cacheRoot: root, fetchImpl: counting });
  assert.equal(called, 2, 'both MCP tools called again');
  assert.equal(res.fromCache, false);
  assert.deepEqual(res.pages.map((p) => p.title), ['Overview repaired']);
});

test('fetchWiki: ttlDays controls staleness (pre-written old fetchedAt, real clock)', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview']) }),
  });
  const idxFile = path.join(repoDirPath(root, REPO), 'index.json');
  const idx = JSON.parse(await fs.readFile(idxFile, 'utf8'));
  idx.fetchedAt = new Date(Date.now() - 8 * 86400000).toISOString(); // 8 days old
  await fs.writeFile(idxFile, JSON.stringify(idx), 'utf8');

  let calls = 0;
  const counting = async (...args) => {
    calls += 1;
    return implFor({ structure: structureBody(), contents: wikiBody(['Overview v2']) })(...args);
  };

  const def = await fetchWiki(REPO, { cacheRoot: root, fetchImpl: counting });
  assert.equal(def.fromCache, false, 'default ttl 7d: 8-day-old cache is stale → refetch');
  assert.equal(calls, 2);

  // reset to 8 days old again, then a generous ttl serves from cache
  const idx2 = await readIndex(root);
  idx2.fetchedAt = new Date(Date.now() - 8 * 86400000).toISOString();
  await fs.writeFile(idxFile, JSON.stringify(idx2), 'utf8');
  const gen = await fetchWiki(REPO, { cacheRoot: root, ttlDays: 30, fetchImpl: neverFetch });
  assert.equal(gen.fromCache, true);
  assert.equal(gen.fresh, true);
});

// ---------------------------------------------------------------------------
// fetchWiki — error paths leave no partial state
// ---------------------------------------------------------------------------

test('fetchWiki: not-indexed McpError propagates and leaves no directory', async (t) => {
  const root = await tempRoot(t);
  const missing = `Error fetching wiki for ${REPO}: Repository not found. Visit https://deepwiki.com/${REPO} to index it.`;
  const impl = async (url, init) => {
    const req = JSON.parse(init.body);
    if (req.params?.name === 'read_wiki_structure') {
      return jsonResponse(200, rpcResult([missing], true));
    }
    return jsonResponse(200, rpcResult(['unused']));
  };

  await expectMcpError(() => fetchWiki(REPO, { cacheRoot: root, fetchImpl: impl }), 'not-indexed');
  await assert.rejects(() => fs.stat(repoDirPath(root, REPO)));
  const entries = await fs.readdir(root);
  assert.deepEqual(entries, [], 'no tmp or partial dirs left behind');
});

test('fetchWiki: contents over maxTotalChars throws before any disk write, size in message', async (t) => {
  const root = await tempRoot(t);
  const big = wikiBody(['Overview'], '\n' + 'x'.repeat(5000));
  await assert.rejects(
    () => fetchWiki(REPO, { cacheRoot: root, maxTotalChars: 100, fetchImpl: implFor({ structure: structureBody(), contents: big }) }),
    (err) => {
      assert.match(err.message, /^wiki too large: \d+ chars$/);
      assert.equal(err.message, `wiki too large: ${big.length} chars`);
      return true;
    },
  );
  await assert.rejects(() => fs.stat(repoDirPath(root, REPO)));
  assert.deepEqual(await fs.readdir(root), []);
});

test('fetchWiki: size guard does not touch an existing cache', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });
  const before = await readIndex(root);

  // The first fetch left a fresh index, so force the network path with refresh.
  await assert.rejects(
    () =>
      fetchWiki(REPO, {
        cacheRoot: root,
        refresh: true,
        maxTotalChars: 10,
        fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Totally Different']) }),
      }),
    /wiki too large/,
  );
  const after = await readIndex(root);
  assert.deepEqual(after, before);
  const qs = await fs.readFile(path.join(repoDirPath(root, REPO), 'pages/02-quick-start.md'), 'utf8');
  assert.ok(qs.includes('Quick Start'), 'old page file still intact');
});

// ---------------------------------------------------------------------------
// Review-Focus-2: atomic dir swap on refresh-over-existing
// ---------------------------------------------------------------------------

test('refresh swap: old content fully replaced, no .tmp-* remnants, index parses', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });
  // sentinel: mutate a cached page so we can prove the swap wiped it
  const page2 = path.join(repoDirPath(root, REPO), 'pages/02-quick-start.md');
  await fs.writeFile(page2, 'SENTINEL-OLD-CONTENT', 'utf8');

  await fetchWiki(REPO, {
    cacheRoot: root,
    refresh: true,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Deep Dive']) }),
  });

  await assert.rejects(() => fs.stat(page2), 'page dropped by the new fetch is gone');
  const deep = await fs.readFile(path.join(repoDirPath(root, REPO), 'pages/02-deep-dive.md'), 'utf8');
  assert.ok(deep.includes('Deep Dive') && !deep.includes('SENTINEL'));
  const stillThere = await fs.readFile(path.join(repoDirPath(root, REPO), 'pages/01-overview.md'), 'utf8');
  assert.ok(!stillThere.includes('SENTINEL'));

  const entries = await fs.readdir(root);
  assert.deepEqual(entries.filter((e) => e.includes('.tmp-')), [], 'no tmp remnants in cacheRoot');
  const idx = await readIndex(root); // parses
  assert.deepEqual(idx.pages.map((p) => p.title), ['Overview', 'Deep Dive']);
});

test('failure during page write: tmp dir removed, old cache untouched, no remnants', async (t) => {
  const root = await tempRoot(t);
  await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview', 'Quick Start']) }),
  });
  const before = await readIndex(root);

  // Sabotage: make pages/ inside the tmp dir an undeletable plain FILE so the
  // page writeFile fails (ENOTDIR). Windows refuses to rm a read-only file
  // (EPERM), which keeps the sabotage in place through the cleanup rm -rf.
  const origMkdir = fs.mkdir;
  let sabotageDir = null;
  t.after(async () => {
    fs.mkdir = origMkdir;
    if (sabotageDir) await fs.chmod(sabotageDir, 0o666).catch(() => {});
  });
  fs.mkdir = async (p, ...rest) => {
    if (p.endsWith('pages')) {
      sabotageDir = p;
      await fs.writeFile(p, 'blocker', 'utf8');
      await fs.chmod(p, 0o444);
      return undefined;
    }
    return origMkdir(p, ...rest);
  };

  await assert.rejects(
    () =>
      fetchWiki(REPO, {
        cacheRoot: root,
        refresh: true,
        fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Brand New']) }),
      }),
    (err) => err && typeof err.code === 'string',
  );
  fs.mkdir = origMkdir;

  const after = await readIndex(root);
  assert.deepEqual(after, before, 'old cache intact');
  const old = await fs.readFile(path.join(repoDirPath(root, REPO), 'pages/01-overview.md'), 'utf8');
  assert.ok(old.includes('Overview') && !old.includes('Brand New'));
  const entries = await fs.readdir(root);
  assert.deepEqual(entries.filter((e) => e.includes('.tmp-')), [], 'no tmp remnants after failure');
});

// ---------------------------------------------------------------------------
// loadIndex
// ---------------------------------------------------------------------------

test('loadIndex: round-trips a valid index written by fetchWiki', async (t) => {
  const root = await tempRoot(t);
  const res = await fetchWiki(REPO, {
    cacheRoot: root,
    fetchImpl: implFor({ structure: structureBody(), contents: wikiBody(['Overview']) }),
  });
  const idx = await loadIndex(root, REPO);
  assert.equal(idx.repo, REPO);
  assert.equal(idx.pageCount, 1);
  assert.equal(idx.fetchedAt, res.fetchedAt);
  assert.deepEqual(idx.pages.map((p) => p.file), ['pages/01-overview.md']);
});

test('loadIndex: missing dir or missing index.json → null', async (t) => {
  const root = await tempRoot(t);
  assert.equal(await loadIndex(root, REPO), null);
  const dir = repoDirPath(root, REPO);
  await fs.mkdir(dir, { recursive: true });
  assert.equal(await loadIndex(root, REPO), null);
});

test('loadIndex: corrupt JSON → null', async (t) => {
  const root = await tempRoot(t);
  const dir = repoDirPath(root, REPO);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'index.json'), '{not json', 'utf8');
  assert.equal(await loadIndex(root, REPO), null);
});

test('loadIndex: schema violations (.repo mismatch, pages not array) → null', async (t) => {
  const root = await tempRoot(t);
  const dir = repoDirPath(root, REPO);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'index.json');

  await fs.writeFile(file, JSON.stringify({ repo: 'other/repo', fetchedAt: new Date().toISOString(), pageCount: 0, totalChars: 0, splitFailed: false, pages: [] }), 'utf8');
  assert.equal(await loadIndex(root, REPO), null, 'repo mismatch');

  await fs.writeFile(file, JSON.stringify({ repo: REPO, fetchedAt: new Date().toISOString(), pages: 'nope' }), 'utf8');
  assert.equal(await loadIndex(root, REPO), null, 'pages not an array');

  await fs.writeFile(file, JSON.stringify({ repo: REPO, fetchedAt: 'yesterday', pages: [] }), 'utf8');
  assert.equal(await loadIndex(root, REPO), null, 'unparsable fetchedAt');

  await fs.writeFile(file, JSON.stringify([1, 2, 3]), 'utf8');
  assert.equal(await loadIndex(root, REPO), null, 'array payload');
});

// ---------------------------------------------------------------------------
// endpoint sanity: fetchImpl sees the real MCP request shape
// ---------------------------------------------------------------------------

test('fetchWiki: parallel fetch path posts both MCP tools for the repo', async (t) => {
  const root = await tempRoot(t);
  const seen = [];
  const spy = async (url, init) => {
    seen.push(JSON.parse(init.body));
    return implFor({ structure: structureBody(), contents: wikiBody(['Overview']) })(url, init);
  };
  await fetchWiki(REPO, { cacheRoot: root, fetchImpl: spy });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen.map((r) => r.params.name).sort(), ['read_wiki_contents', 'read_wiki_structure']);
  for (const r of seen) {
    assert.equal(r.params.arguments.repoName, REPO);
    assert.equal(r.jsonrpc, '2.0');
    assert.equal(r.method, 'tools/call');
  }
});

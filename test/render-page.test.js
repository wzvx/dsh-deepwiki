// test/render-page.test.js — renderPage (part 3 of lib/cache.js): page lookup by ref,
// character windowing with offset continuation, truncation marker.
// Disk-backed like cache-disk.test.js: fetchWiki with an injected fake fetchImpl into
// an fs.mkdtemp cacheRoot. No network, no global fetch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { fetchWiki, renderPage } from '../lib/cache.js';

const REPO = 'acme/widgets';

// ---------------------------------------------------------------------------
// helpers (same canned-RPC style as cache-disk.test.js)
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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-deepwiki-render-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Fetch a wiki whose pages are `specs` ([{ title, body }]) into a fresh temp
 * cacheRoot via a fake fetchImpl; returns { index, root }. Page files on disk
 * then hold exactly `# Page: <title>\n\n<body>` (splitPages prepends page 1's
 * boundary line to everything before it, so prefix bodies start at line 1).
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

test('full small page renders whole text with no truncated marker', async (t) => {
  const body = '# Heading\n\nLine one.\nLine two.';
  const { index, root } = await fixture(t, [{ title: 'Overview', body }]);
  const full = `# Page: Overview\n\n${body}`; // file on disk includes its boundary line

  const res = await renderPage(index, root, 1, {});
  assert.equal(res.ok, true);
  assert.equal(res.text, full);
  assert.ok(!res.text.includes('[truncated'), 'no marker when nothing was cut');
  assert.equal(res.header, `[page 1 · "Overview" · ${full.length} chars · offset 0]`);
});

test('maxChars cut → exact marker arithmetic and continuation from nextOffset', async (t) => {
  const para = 'x'.repeat(40) + ' middle ' + 'y'.repeat(40);
  const { index, root } = await fixture(t, [{ title: 'Guide', body: para }]);
  const full = `# Page: Guide\n\n${para}`;

  const first = await renderPage(index, root, 1, { maxChars: 50 });
  assert.equal(first.ok, true);
  assert.equal(first.text, full.slice(0, 50) + '\n[truncated: nextOffset=50]');
  assert.equal(first.header, `[page 1 · "Guide" · ${full.length} chars · offset 0]`);

  // continuation is capped by maxChars too: second window shows chars 50–99,
  // so its marker points at 100; the third call drains the file to EOF (no marker).
  const rest = await renderPage(index, root, 1, { maxChars: 50, offset: 50 });
  assert.equal(rest.text, full.slice(50, 100) + '\n[truncated: nextOffset=100]');

  const tail = await renderPage(index, root, 1, { maxChars: 50, offset: 100 });
  assert.equal(tail.text, full.slice(100));
  assert.ok(!tail.text.includes('[truncated'), 'EOF window has no marker');

  // stitching the windows back together reproduces the file minus markers
  const stitched = first.text.replace(/\n\[truncated: nextOffset=\d+\]$/, '') +
    rest.text.replace(/\n\[truncated: nextOffset=\d+\]$/, '') +
    tail.text;
  assert.equal(stitched, full);
});

test('offset past end → empty text plus same marker at size', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Short', body: 'tiny body' }]);
  const size = `# Page: Short\n\ntiny body`.length;

  const res = await renderPage(index, root, 1, { offset: size + 100 });
  assert.equal(res.ok, true);
  assert.equal(res.text, `\n[truncated: nextOffset=${size}]`);
  assert.equal(res.header, `[page 1 · "Short" · ${size} chars · offset ${size + 100}]`);

  // offset exactly at the end behaves like past-the-end: empty slice + marker at size
  const atEnd = await renderPage(index, root, 1, { offset: size });
  assert.equal(atEnd.ok, true);
  assert.equal(atEnd.text, `\n[truncated: nextOffset=${size}]`);
});

test('ambiguous ref → ok:false kind ambiguous with n + title candidates', async (t) => {
  const { index, root } = await fixture(t, [
    { title: 'API Reference', body: 'a' },
    { title: 'Data API', body: 'b' },
    { title: 'Unrelated', body: 'c' },
  ]);

  const res = await renderPage(index, root, 'api', {});
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'ambiguous');
  assert.deepEqual(res.candidates, [
    { n: 1, title: 'API Reference' },
    { n: 2, title: 'Data API' },
  ]);
});

test('missing file on disk despite index → ok:false kind missing', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Doomed', body: 'content' }]);
  const idx = JSON.parse(await fs.readFile(path.join(root, 'acme__widgets', 'index.json'), 'utf8'));
  await fs.rm(path.join(root, 'acme__widgets', idx.pages[0].file));

  const res = await renderPage(index, root, 1, {});
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'missing');
});

test('numeric string ref matches page number; unknown number → missing', async (t) => {
  const { index, root } = await fixture(t, [
    { title: 'First', body: 'one' },
    { title: 'Second', body: 'two' },
  ]);

  const hit = await renderPage(index, root, '2', {});
  assert.equal(hit.ok, true);
  assert.equal(hit.header, `[page 2 · "Second" · ${`# Page: Second\n\ntwo`.length} chars · offset 0]`);
  assert.equal(hit.text, `# Page: Second\n\ntwo`);

  const miss = await renderPage(index, root, '9', {});
  assert.equal(miss.ok, false);
  assert.equal(miss.kind, 'missing');
});

test('edge windows: maxChars 0 loops safely; negative offset clamps to 0', async (t) => {
  const { index, root } = await fixture(t, [{ title: 'Short', body: 'tiny body' }]);
  const size = `# Page: Short\n\ntiny body`.length;

  // maxChars 0 shows nothing and reports nextOffset = offset — a caller that
  // blindly re-passes it would loop; the marker is still exact.
  const zero = await renderPage(index, root, 1, { maxChars: 0 });
  assert.equal(zero.text, `\n[truncated: nextOffset=0]`);

  const neg = await renderPage(index, root, 1, { offset: -5 });
  assert.equal(neg.text, `# Page: Short\n\ntiny body`);
  assert.equal(neg.header, `[page 1 · "Short" · ${size} chars · offset 0]`);
});

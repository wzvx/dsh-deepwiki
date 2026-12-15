import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MCP_ENDPOINT,
  McpError,
  extractText,
  callTool,
  callToolWithRetry,
  readStructure,
  readContents,
  askQuestion,
} from '../lib/mcp.js';

// ---------------------------------------------------------------------------
// helpers (no network anywhere: fetchImpl is always injected)
// ---------------------------------------------------------------------------

function jsonResponse(status, obj) {
  return { status, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(obj) };
}

function textResponse(status, body, contentType = 'text/plain') {
  return { status, headers: { get: () => contentType }, text: async () => body };
}

const rpcResult = (texts, isError = false) => ({
  jsonrpc: '2.0',
  id: 1,
  result: { content: texts.map((t) => ({ type: 'text', text: t })), isError },
});

test('askQuestion: upstream "View this search on DeepWiki" footer is stripped at the source', async () => {
  const tail = 'View this search on DeepWiki: https://deepwiki.com/search/40f6862d-fa02-444d-8e6a-5497d28578bf';
  const withFooter = async () => jsonResponse(200, rpcResult(['Ky retries idempotent requests.\n\n' + tail]));
  assert.equal(await askQuestion('a/b', 'q', { fetchImpl: withFooter }), 'Ky retries idempotent requests.\n');
  const plain = async () => jsonResponse(200, rpcResult(['plain answer']));
  assert.equal(await askQuestion('a/b', 'q', { fetchImpl: plain }), 'plain answer', 'no footer -> verbatim');
});

async function expectMcpError(fn, kind) {
  const err = await fn().then(() => null, (e) => e);
  assert.ok(err instanceof McpError, `expected McpError, got ${err}`);
  assert.equal(err.kind, kind, `expected kind ${kind}, got ${err.kind}: ${err.message}`);
  return err;
}

// ---------------------------------------------------------------------------
// extractText (pure)
// ---------------------------------------------------------------------------

test('extractText: success joins result.content[].text with newline', () => {
  const out = extractText({ status: 200, body: JSON.stringify(rpcResult(['# Title', 'body text'])) });
  assert.equal(out, '# Title\nbody text');
});

test('extractText: SSE body — concat data: lines, parse LAST one', () => {
  const sse =
    'event: message\n' +
    'data: {"jsonrpc":"2.0","id":0,"result":{"ping":true}}\n' +
    '\n' +
    'event: message\n' +
    'data: ' +
    JSON.stringify(rpcResult(['sse answer'])) +
    '\n';
  const out = extractText({ status: 200, body: sse });
  assert.equal(out, 'sse answer');
});

test('extractText: status >= 400 → transient', async () => {
  await expectMcpError(
    async () => extractText({ status: 500, body: 'Internal Server Error' }),
    'transient',
  );
});

test('extractText: HTML body (not JSON, not SSE) → transient', async () => {
  const html = '<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>';
  await expectMcpError(async () => extractText({ status: 200, body: html }), 'transient');
});

test('extractText: JSON-RPC error member → tool-error', async () => {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'Method not found' } });
  const err = await expectMcpError(async () => extractText({ status: 200, body }), 'tool-error');
  assert.match(err.message, /Method not found/);
});

test('extractText: isError true + Repository not found → not-indexed', async () => {
  const body = JSON.stringify(
    rpcResult(
      ['Error fetching wiki for some/repo: Repository not found. Visit https://deepwiki.com/some/repo to index it.'],
      true,
    ),
  );
  await expectMcpError(async () => extractText({ status: 200, body }), 'not-indexed');
});

test('extractText: plain text Error fetching wiki … (isError false) → not-indexed', async () => {
  const body =
    'Error fetching wiki for some/repo: Repository not found. Visit https://deepwiki.com/some/repo to index it.';
  await expectMcpError(async () => extractText({ status: 200, body }), 'not-indexed');
});

test('extractText: isError true without Repository not found → tool-error', async () => {
  const body = JSON.stringify(rpcResult(['Error fetching wiki for some/repo: upstream timeout'], true));
  await expectMcpError(async () => extractText({ status: 200, body }), 'tool-error');
});

// ---------------------------------------------------------------------------
// callTool
// ---------------------------------------------------------------------------

test('callTool: happy JSON body returns text and posts correct request', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse(200, rpcResult(['structure tree']));
  };
  const out = await callTool('read_wiki_structure', { repoName: 'kythx/watchdog' }, { fetchImpl });
  assert.equal(out, 'structure tree');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, MCP_ENDPOINT);
  assert.equal(calls[0].url, 'https://mcp.deepwiki.com/mcp');
  const init = calls[0].init;
  assert.equal(init.method, 'POST');
  const headers = init.headers;
  assert.equal(headers['Content-Type'], 'application/json');
  assert.equal(headers['Accept'], 'application/json, text/event-stream');
  assert.equal(headers['User-Agent'], 'dsh-deepwiki/0.1.0');
  const payload = JSON.parse(init.body);
  assert.equal(payload.jsonrpc, '2.0');
  assert.equal(payload.method, 'tools/call');
  assert.deepEqual(payload.params, { name: 'read_wiki_structure', arguments: { repoName: 'kythx/watchdog' } });
  assert.ok(payload.id != null);
});

test('callTool: SSE body response returns text', async () => {
  const sse = 'event: message\ndata: ' + JSON.stringify(rpcResult(['contents markdown'])) + '\n\n';
  const fetchImpl = async () => textResponse(200, sse, 'text/event-stream');
  const out = await callTool('read_wiki_contents', { repoName: 'a/b' }, { fetchImpl });
  assert.equal(out, 'contents markdown');
});

test('callTool: HTTP 500 → McpError transient', async () => {
  const fetchImpl = async () => textResponse(500, 'Internal Server Error');
  await expectMcpError(() => callTool('ask_wiki_question', { repoName: 'a/b', question: 'q' }, { fetchImpl }), 'transient');
});

test('callTool: HTML body → transient', async () => {
  const fetchImpl = async () => textResponse(200, '<html><body>Cloudflare</body></html>', 'text/html');
  await expectMcpError(() => callTool('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl }), 'transient');
});

test('callTool: isError + Repository not found → not-indexed', async () => {
  const fetchImpl = async () =>
    jsonResponse(
      200,
      rpcResult(
        ['Error fetching wiki for a/b: Repository not found. Visit https://deepwiki.com/a/b to index it.'],
        true,
      ),
    );
  await expectMcpError(() => callTool('read_wiki_contents', { repoName: 'a/b' }, { fetchImpl }), 'not-indexed');
});

test('callTool: timeout via aborting signal → transient', async () => {
  const fetchImpl = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const e = new Error('The operation was aborted');
        e.name = 'AbortError';
        reject(e);
      });
      // never resolves on its own
    });
  await expectMcpError(
    () => callTool('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl, timeoutMs: 50 }),
    'transient',
  );
});

test('callTool: network rejection → transient', async () => {
  const fetchImpl = async () => {
    throw new TypeError('fetch failed');
  };
  await expectMcpError(() => callTool('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl }), 'transient');
});

// ---------------------------------------------------------------------------
// convenience wrappers
// ---------------------------------------------------------------------------

test('readStructure/readContents/askQuestion map args to tool names', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(JSON.parse(init.body));
    return jsonResponse(200, rpcResult(['ok']));
  };
  assert.equal(await readStructure('a/b', { fetchImpl }), 'ok');
  assert.equal(await readContents('a/b', { fetchImpl }), 'ok');
  assert.equal(await askQuestion('a/b', 'what does this do?', { fetchImpl }), 'ok');
  assert.deepEqual(seen[0].params, { name: 'read_wiki_structure', arguments: { repoName: 'a/b' } });
  assert.deepEqual(seen[1].params, { name: 'read_wiki_contents', arguments: { repoName: 'a/b' } });
  assert.deepEqual(seen[2].params, {
    name: 'ask_wiki_question',
    arguments: { repoName: 'a/b', question: 'what does this do?' },
  });
});

// ---------------------------------------------------------------------------
// callToolWithRetry
// ---------------------------------------------------------------------------

test('retry: first call transient, second ok → returns ok, fetchImpl called twice', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    if (n === 1) return textResponse(503, 'try again');
    return jsonResponse(200, rpcResult(['recovered']));
  };
  const out = await callToolWithRetry('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl, delayMs: 0 });
  assert.equal(out, 'recovered');
  assert.equal(n, 2);
});

test('retry: tool-error is NOT retried — exactly one call', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return jsonResponse(200, { jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'bad repo name' } });
  };
  await expectMcpError(
    () => callToolWithRetry('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl, delayMs: 0 }),
    'tool-error',
  );
  assert.equal(n, 1);
});

test('retry: not-indexed is NOT retried — exactly one call', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return jsonResponse(
      200,
      rpcResult(
        ['Error fetching wiki for a/b: Repository not found. Visit https://deepwiki.com/a/b to index it.'],
        true,
      ),
    );
  };
  await expectMcpError(
    () => callToolWithRetry('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl, delayMs: 0 }),
    'not-indexed',
  );
  assert.equal(n, 1);
});

test('retry: still transient after retry → throws transient', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return textResponse(500, 'boom');
  };
  await expectMcpError(
    () => callToolWithRetry('read_wiki_structure', { repoName: 'a/b' }, { fetchImpl, delayMs: 0 }),
    'transient',
  );
  assert.equal(n, 2);
});

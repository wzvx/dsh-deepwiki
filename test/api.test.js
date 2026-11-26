// test/api.test.js — lib/api.js dispatcher (phase 2). Fully offline: every
// side effect (listRepos/deleteRepo/cleanupRepos/fetchWiki/saveConfig/lock)
// is an injected fake. Pins the HTTP envelope, status mapping, in-flight 409
// and input validation.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createHandler, ApiError, distinctiveTerm } from '../lib/api.js';
import { ManageError } from '../lib/manage.js';
import { McpError } from '../lib/mcp.js';

function fakeReq({ method = 'GET', url = '/deepwiki/api/repos', body }) {
  const req = { method, url };
  if (body !== undefined) {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    req[Symbol.asyncIterator] = async function* () {
      yield Buffer.from(payload);
    };
  }
  return req;
}

function fakeRes() {
  return {
    statusCode: 0,
    headers: null,
    body: '',
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    end(text) {
      this.body = String(text ?? '');
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

function baseDeps(over = {}) {
  const rows = [{ dir: 'acme__widgets', repo: 'acme/widgets', corrupt: false, pageCount: 3, totalChars: 1234, splitFailed: false, fetchedAt: '2026-01-18T00:00:00.000Z', ageDays: 2, fresh: true, bytes: 900 }];
  const calls = [];
  const locks = new Set();
  return {
    prefix: '/deepwiki/api',
    cacheRoot: 'C:\\tmp\\cache',
    version: '0.2.0-test',
    getConfig: () => ({ ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000 }),
    defaults: { ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000 },
    ranges: { ttlDays: [1, 90], pageMaxChars: [1000, 60000], askTimeoutMs: [5000, 300000] },
    listRepos: async () => rows,
    deleteRepo: async (root, repo) => {
      calls.push(['delete', root, repo]);
      if (repo === 'gone/x') throw new ManageError('NO_CACHE', 'no cached wiki for gone/x');
      return { repo };
    },
    cleanupRepos: async (root, opts) => {
      calls.push(['cleanup', root, opts.mode]);
      return { removed: ['old/repo'], kept: 1 };
    },
    fetchWiki: async (repo, opts) => {
      calls.push(['fetch', repo, opts.refresh === true]);
      if (repo === 'un/indexed') throw new McpError('not-indexed', 'Error fetching wiki: un/indexed');
      if (repo === 'boom/net') throw new McpError('transient', 'HTTP 500');
      if (repo === 'huge/wiki') throw new Error('wiki too large: 9000000 chars');
      if (repo === 'weird/fail') throw new Error('kaboom');
      return { repo, fromCache: opts.refresh === true ? false : true, fresh: true, structure: 'X'.repeat(5000), totalChars: 4321, pageCount: 5, splitFailed: false, fetchedAt: '2026-01-20T00:00:00.000Z', ageDays: 0 };
    },
    acquireFetch: (key) => {
      if (locks.has(key)) return false;
      locks.add(key);
      return true;
    },
    releaseFetch: (key) => locks.delete(key),
    saveConfig: async (patch) => {
      calls.push(['config', patch]);
    },
    now: () => Date.parse('2026-01-20T00:00:00.000Z'),
    _calls: calls,
    _locks: locks,
    ...over,
  };
}

async function call(deps, req) {
  const res = fakeRes();
  await createHandler(deps)(req, res);
  return res;
}

test('GET repos → rows + meta envelope', async () => {
  const res = await call(baseDeps(), fakeReq({ url: '/deepwiki/api/repos' }));
  assert.equal(res.statusCode, 200);
  const p = res.json();
  assert.equal(p.ok, true);
  assert.equal(p.result.repos.length, 1);
  assert.equal(p.result.repos[0].repo, 'acme/widgets');
  assert.equal(p.result.dataDir, 'C:\\tmp\\cache');
  assert.equal(p.result.ttlDays, 7);
  assert.equal(p.result.version, '0.2.0-test');
  assert.equal(p.result.totalBytes, 900);
});

test('GET config → current + defaults + ranges + dataDir', async () => {
  const res = await call(baseDeps(), fakeReq({ url: '/deepwiki/api/config' }));
  const p = res.json();
  assert.equal(p.ok, true);
  assert.deepEqual(p.result.current, { ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000 });
  assert.deepEqual(p.result.ranges, { ttlDays: [1, 90], pageMaxChars: [1000, 60000], askTimeoutMs: [5000, 300000] });
  assert.equal(p.result.dataDir, 'C:\\tmp\\cache');
});

test('POST fetch happy path strips structure, keeps summary fields', async () => {
  const deps = baseDeps();
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'acme/widgets' } }));
  const p = res.json();
  assert.equal(p.ok, true);
  assert.equal(p.result.repo, 'acme/widgets');
  assert.equal(p.result.pageCount, 5);
  assert.equal(p.result.fromCache, true);
  assert.equal('structure' in p.result, false);
  assert.deepEqual(deps._calls[0], ['fetch', 'acme/widgets', false]);
  assert.equal(deps._locks.size, 0, 'lock must be released after fetch');
});

test('POST fetch refresh=true passes through', async () => {
  const deps = baseDeps();
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'acme/widgets', refresh: true } }));
  assert.equal(res.json().result.fromCache, false);
  assert.deepEqual(deps._calls[0], ['fetch', 'acme/widgets', true]);
});

test('POST fetch validation + error mapping', async () => {
  const deps = baseDeps();
  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: '../evil' } }));
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.json().error.code, 'BAD_REPO');

  const noRepo = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: {} }));
  assert.equal(noRepo.json().error.code, 'BAD_REPO');

  const notIndexed = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'un/indexed' } }));
  assert.equal(notIndexed.statusCode, 400);
  assert.equal(notIndexed.json().error.code, 'NOT_INDEXED');

  const net = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'boom/net' } }));
  assert.equal(net.statusCode, 502);
  assert.equal(net.json().error.code, 'UPSTREAM');

  const huge = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'huge/wiki' } }));
  assert.equal(huge.statusCode, 400);
  assert.equal(huge.json().error.code, 'TOO_LARGE');

  const weird = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'weird/fail' } }));
  assert.equal(weird.statusCode, 500);
  assert.equal(weird.json().error.code, 'INTERNAL');
});

test('POST fetch while in flight → 409 IN_FLIGHT, lock survives failure', async () => {
  const deps = baseDeps({
    fetchWiki: async () => {
      const second = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'acme/widgets' } }));
      assert.equal(second.statusCode, 409);
      assert.equal(second.json().error.code, 'IN_FLIGHT');
      return { repo: 'acme/widgets', fromCache: false, fresh: true, totalChars: 1, pageCount: 1, splitFailed: false, fetchedAt: '2026-01-20T00:00:00.000Z', ageDays: 0, structure: 'x' };
    },
  });
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'acme/widgets' } }));
  assert.equal(res.statusCode, 200);
  assert.equal(deps._locks.size, 0);
});

test('lock released even when fetch throws', async () => {
  const deps = baseDeps();
  await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: { repo: 'boom/net' } }));
  assert.equal(deps._locks.size, 0);
});

test('POST delete maps NO_CACHE→404, BAD_REPO→400', async () => {
  const deps = baseDeps();
  const ok = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/delete', body: { repo: 'acme/widgets' } }));
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json().result, { repo: 'acme/widgets', deleted: true });
  const miss = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/delete', body: { repo: 'gone/x' } }));
  assert.equal(miss.statusCode, 404);
  assert.equal(miss.json().error.code, 'NO_CACHE');
  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/delete', body: { repo: 'bad' } }));
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.json().error.code, 'BAD_REPO');
});

test('POST cleanup modes + BAD_MODE', async () => {
  const deps = baseDeps();
  const exp = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/cleanup', body: { mode: 'expired' } }));
  assert.deepEqual(exp.json().result, { removed: ['old/repo'], kept: 1 });
  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/cleanup', body: { mode: 'everything' } }));
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.json().error.code, 'BAD_MODE');
});

test('POST config validates, clamps nothing (strict), forwards patch', async () => {
  const deps = baseDeps();
  const ok = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { ttlDays: 3, askTimeoutMs: 60000 } }));
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json().result, { saved: { ttlDays: 3, askTimeoutMs: 60000 }, restart: true });
  assert.deepEqual(deps._calls[0], ['config', { ttlDays: 3, askTimeoutMs: 60000 }]);

  const empty = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: {} }));
  assert.equal(empty.json().error.code, 'NO_FIELDS');
  const nan = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { ttlDays: 'abc' } }));
  assert.equal(nan.statusCode, 400);
  assert.equal(nan.json().error.code, 'BAD_CONFIG');
  const oob = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { ttlDays: 900 } }));
  assert.equal(oob.json().error.code, 'BAD_CONFIG');
  const frac = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { askTimeoutMs: 1.5 } }));
  assert.equal(frac.json().error.code, 'BAD_CONFIG');
});

test('POST config with unavailable editor → 400 CONFIG_UNAVAILABLE', async () => {
  const deps = baseDeps({
    saveConfig: async () => {
      throw new ApiError('CONFIG_UNAVAILABLE', 400, 'configuration cannot be saved in this profile');
    },
  });
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { ttlDays: 5 } }));
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().error.code, 'CONFIG_UNAVAILABLE');
});

test('unknown route 404, bad JSON 400, wrong method falls through 404', async () => {
  const deps = baseDeps();
  const nf = await call(deps, fakeReq({ url: '/deepwiki/api/nope' }));
  assert.equal(nf.statusCode, 404);
  assert.equal(nf.json().error.code, 'NOT_FOUND');
  const bj = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/fetch', body: '{oops' }));
  assert.equal(bj.statusCode, 400);
  assert.equal(bj.json().error.code, 'BAD_JSON');
  const wm = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/repos', body: {} }));
  assert.equal(wm.statusCode, 404);
});

test('GET without body iterator is fine; trailing slashes normalize', async () => {
  const res = await call(baseDeps(), fakeReq({ url: '/deepwiki/api/repos/' }));
  assert.equal(res.statusCode, 200);
});

// ==== 0.3.0: /brief + /ask (panel 速览 + 追问) ====

test('distinctiveTerm: longest non-stopword latin token; short/CJK questions → null', () => {
  assert.equal(distinctiveTerm('How does the retry mechanism work?'), 'mechanism')
  assert.equal(distinctiveTerm('what is this'), null)
  assert.equal(distinctiveTerm('这个库怎么做请求取消'), null)
  assert.equal(distinctiveTerm('ky instance merging'), 'instance')
  assert.equal(distinctiveTerm('42 and 7'), null)
})

test('POST /brief → buildBrief(index, cacheRoot, {now}) through the envelope; no fetch lock', async () => {
  const seen = []
  const deps = baseDeps({
    loadIndex: async (root, repo) => repo === 'acme/widgets'
      ? { repo, pages: [{ n: 1, title: 'Overview', file: 'pages/01-overview.md', chars: 5 }], fetchedAt: '2026-01-18T00:00:00.000Z' }
      : null,
    buildBrief: async (index, root, opts) => {
      seen.push({ repo: index.repo, root, now: opts.now() })
      return { repo: index.repo, conclusion: 'c', sections: [] }
    },
  })
  const ok = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ok.json().result, { repo: 'acme/widgets', conclusion: 'c', sections: [] })
  assert.deepEqual(seen, [{ repo: 'acme/widgets', root: 'C:\\tmp\\cache', now: Date.parse('2026-01-20T00:00:00.000Z') }])
  assert.equal(deps._locks.size, 0, 'brief is read-only: never takes the fetch mutex')

  const miss = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'other/x' } }))
  assert.equal(miss.statusCode, 404)
  assert.equal(miss.json().error.code, 'NO_CACHE')

  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'a/b/c' } }))
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().error.code, 'BAD_REPO')
})

test('POST /ask upstream success: term evidence + source=upstream, opts threaded', async () => {
  const seen = []
  const deps = baseDeps({
    loadIndex: async (root, repo) => ({ repo, fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Retry Mechanism', file: 'pages/01.md', chars: 10 }] }),
    searchPages: async (index, root, term, opts) => {
      seen.push(['search', term, opts.limit, opts.contextLines])
      return { hits: [{ n: 1, title: 'Retry Mechanism', line: 3, snippet: 'retry lives here' }], totalMatches: 1, truncated: false }
    },
    askQuestion: async (repo, question, opts) => {
      seen.push(['ask', repo, question, opts.timeoutMs])
      return 'Ky retries idempotent requests.'
    },
  })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'How does the retry mechanism work?' } }))
  const p = res.json()
  assert.equal(res.statusCode, 200)
  assert.equal(p.ok, true)
  assert.equal(p.result.source, 'upstream')
  assert.equal(p.result.term, 'mechanism')
  assert.equal(p.result.answer, 'Ky retries idempotent requests.')
  assert.equal(p.result.note, null)
  assert.deepEqual(p.result.evidence, [{ n: 1, title: 'Retry Mechanism', snippet: 'retry lives here' }])
  assert.deepEqual(seen, [['search', 'mechanism', 3, 1], ['ask', 'acme/widgets', 'How does the retry mechanism work?', 90000]])
  assert.equal(deps._locks.size, 0)
})

test('POST /ask upstream failure degrades to local evidence (source=local + note)', async () => {
  const deps = baseDeps({
    loadIndex: async (root, repo) => ({ repo, fetchedAt: '2026-01-18T00:00:00.000Z', pages: [] }),
    searchPages: async () => ({ hits: [{ n: 2, title: 'T', line: 1, snippet: 's' }], totalMatches: 1, truncated: false }),
    askQuestion: async () => { throw new McpError('transient', 'HTTP 500') },
  })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'tell me about hooks' } }))
  assert.equal(res.statusCode, 200)
  const p = res.json()
  assert.equal(p.result.source, 'local')
  assert.equal(p.result.answer, null)
  assert.equal(p.result.note, 'HTTP 500')
  assert.equal(p.result.term, 'hooks')
  assert.deepEqual(p.result.evidence, [{ n: 2, title: 'T', snippet: 's' }])
})

test('POST /ask validation: BAD_REPO / BAD_QUESTION / NO_CACHE / non-Mcp errors rethrown', async () => {
  const deps = baseDeps({
    loadIndex: async (root, repo) => (repo === 'acme/widgets' ? { repo, fetchedAt: 'x', pages: [] } : null),
    searchPages: async () => ({ hits: [], totalMatches: 0, truncated: false }),
    askQuestion: async () => { throw new Error('kaboom') },
  })
  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'bad', question: 'anything works' } }))
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().error.code, 'BAD_REPO')
  const short = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'x' } }))
  assert.equal(short.statusCode, 400)
  assert.equal(short.json().error.code, 'BAD_QUESTION')
  const nocache = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'other/x', question: 'anything works' } }))
  assert.equal(nocache.statusCode, 404)
  assert.equal(nocache.json().error.code, 'NO_CACHE')
  const boom = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'generic failure here' } }))
  assert.equal(boom.statusCode, 500)
  assert.equal(boom.json().error.code, 'INTERNAL')
})

test('POST /ask with no distinctive term skips evidence search', async () => {
  let searched = 0
  const deps = baseDeps({
    loadIndex: async (root, repo) => ({ repo, fetchedAt: 'x', pages: [] }),
    searchPages: async () => { searched += 1; return { hits: [], totalMatches: 0, truncated: false } },
    askQuestion: async () => 'answer',
  })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'what is this' } }))
  assert.equal(res.statusCode, 200)
  assert.equal(searched, 0)
  assert.deepEqual(res.json().result.evidence, [])
  assert.equal(res.json().result.term, null)
})


// test/api.test.js — lib/api.js dispatcher (phase 2). Fully offline: every
// side effect (listRepos/deleteRepo/cleanupRepos/fetchWiki/saveConfig/lock)
// is an injected fake. Pins the HTTP envelope, status mapping, in-flight 409
// and input validation.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createHandler, ApiError, distinctiveTerm, mergeWithExcerpt, synthNote } from '../lib/api.js';
import { BRIEF_ZH_PROMPT_VERSION } from '../lib/brief.js';
import { ManageError } from '../lib/manage.js';
import { McpError } from '../lib/mcp.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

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
    // aiProvider=off：0.5/0.6 那批「本地摘录=纯摘录 / 只翻译」的用例保持原形状；0.7 的提炼
    // 用例显式覆盖 aiProvider（完全不带 ai/translate 键的配置才等于新默认 ai）。
    getConfig: () => ({ ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000, aiProvider: 'off' }),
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
  assert.deepEqual(p.result.current, { ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000, aiProvider: 'off' });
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

test('POST /brief lang=en → wrapped local result via buildBrief(index, cacheRoot, {now}); no fetch lock', async () => {
  const seen = []
  const deps = baseDeps({
    loadIndex: async (root, repo) => repo === 'acme/widgets'
      ? { repo, pages: [{ n: 1, title: 'Overview', file: 'pages/01-overview.md', chars: 5 }], fetchedAt: '2026-01-18T00:00:00.000Z' }
      : null,
    buildBrief: async (index, root, opts) => {
      seen.push({ repo: index.repo, root, now: opts.now(), lang: opts.lang })
      return { repo: index.repo, conclusion: 'c', sections: [] }
    },
  })
  const ok = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', lang: 'en' } }))
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ok.json().result, { kind: 'local', source: 'local', note: null, provider: null, brief: { repo: 'acme/widgets', conclusion: 'c', sections: [] } })
  assert.deepEqual(seen, [{ repo: 'acme/widgets', root: 'C:\\tmp\\cache', now: Date.parse('2026-01-20T00:00:00.000Z'), lang: 'en' }])
  assert.equal(seen[0].lang, 'en', 'panel EN language must reach buildBrief so scaffolding is English')
  assert.equal(deps._locks.size, 0, 'brief is read-only: never takes the fetch mutex')

  const miss = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'other/x' } }))
  assert.equal(miss.statusCode, 404)
  assert.equal(miss.json().error.code, 'NO_CACHE')

  const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'a/b/c' } }))
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().error.code, 'BAD_REPO')
})

test('POST /brief zh: upstream md -> kind zh + wiki.zh.md; second call source=cache; force re-asks', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-brief-zh-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true })
  let asks = 0
  const ZH_MD = [
    '一句话：Ky 是极简 HTTP 客户端。',
    '',
    '## 1. 一句话定位 + 它解决什么问题',
    '正文一。',
    '',
    '## 3. 快速上手：安装 + 最小可运行示例',
    '',
    '```js',
    "import ky from 'ky'",
    '```',
    '',
    '## 7. 深入阅读路径',
    '1. Overview',
    '',
    'View this search on DeepWiki: https://deepwiki.com/search/40f6862d-fa02-444d-8e6a-5497d28578bf',
  ].join('\n')
  const deps = baseDeps({
    cacheRoot: root,
    loadIndex: async () => ({ repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 3 }], totalChars: 3 }),
    buildBrief: async () => { throw new Error('buildBrief must not run when zh brief succeeds') },
    askQuestion: async (repo, question, opts) => {
      asks++
      assert.equal(repo, 'acme/widgets')
      assert.ok(question.includes('简体中文'), 'prompt asks for Chinese output')
      assert.ok(question.includes('## 7. 深入阅读路径'), 'prompt pins the 7-section outline')
      assert.equal(opts.timeoutMs, 90000)
      return ZH_MD
    },
  })
  const first = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  assert.equal(first.statusCode, 200)
  const p = first.json().result
  assert.equal(p.kind, 'zh')
  assert.equal(p.source, 'upstream')
  assert.equal(p.note, null)
  assert.equal(p.brief.conclusion, 'Ky 是极简 HTTP 客户端。')
  assert.equal(p.brief.sections.length, 7)
  assert.equal(p.brief.sections[1].body, null, 'missing section 2 is gap-filled, not invented')
  assert.ok(p.brief.sections[2].body.includes('import ky'), 'fenced code survives parsing')
  assert.equal(p.brief.sections[6].body, '1. Overview', 'upstream share footer must not join the last section')
  assert.ok(!JSON.stringify(p.brief).includes('deepwiki.com/search'), 'footer must not reach the panel')
  const cached = await fs.readFile(path.join(root, 'acme__widgets', 'wiki.zh.md'), 'utf8')
  assert.ok(cached.startsWith('<!-- dsh-deepwiki-brief-zh pv=' + BRIEF_ZH_PROMPT_VERSION + ' fetchedAt=2026-01-18T00:00:00.000Z -->'), 'cache head binds prompt version + fetchedAt')
  assert.ok(!cached.includes('deepwiki.com/search'), 'upstream share footer must never be cached')
  assert.equal(asks, 1)

  const second = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  const p2 = second.json().result
  assert.equal(p2.kind, 'zh')
  assert.equal(p2.source, 'cache')
  assert.equal(p2.brief.conclusion, 'Ky 是极简 HTTP 客户端。')
  assert.equal(asks, 1, 'cache hit must not ask upstream again')

  const forced = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', force: true } }))
  assert.equal(forced.json().result.source, 'upstream')
  assert.equal(asks, 2, 'force bypasses the cache')
})

test('POST /brief zh fallbacks: upstream error or malformed md -> local excerpt + note; nothing half-cached', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-brief-zh-bad-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true })
  const idx = { repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 3 }], totalChars: 3 }
  const errDeps = baseDeps({
    cacheRoot: root,
    loadIndex: async () => idx,
    buildBrief: async () => ({ repo: 'acme/widgets', conclusion: 'local c', sections: [] }),
    askQuestion: async () => { throw new McpError('transient', 'HTTP 500') },
  })
  const r1 = await call(errDeps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  const p1 = r1.json().result
  assert.equal(r1.statusCode, 200)
  assert.equal(p1.kind, 'local')
  assert.equal(p1.source, 'local')
  assert.equal(p1.brief.conclusion, 'local c')
  assert.ok(p1.note.includes('中文速览生成失败'), 'note explains the upstream failure')
  await assert.rejects(fs.stat(path.join(root, 'acme__widgets', 'wiki.zh.md')), 'failed generation must not be cached')

  const badDeps = baseDeps({
    cacheRoot: root,
    loadIndex: async () => idx,
    buildBrief: async () => ({ repo: 'acme/widgets', conclusion: 'local c', sections: [] }),
    askQuestion: async () => 'just prose without any section headings at all',
  })
  const r2 = await call(badDeps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  const p2 = r2.json().result
  assert.equal(p2.kind, 'local')
  assert.ok(p2.note.includes('7 段'), 'note explains the malformed format fallback')
  await assert.rejects(fs.stat(path.join(root, 'acme__widgets', 'wiki.zh.md')))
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
      // 上游正文末尾的分享页脚必须在面板层被剥掉（注入实现绕过 mcp.js，这里单测 api 自己的兜底）
      return 'Ky retries idempotent requests.\n\nView this search on DeepWiki: https://deepwiki.com/search/abc'
    },
  })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/ask', body: { repo: 'acme/widgets', question: 'How does the retry mechanism work?' } }))
  const p = res.json()
  assert.equal(res.statusCode, 200)
  assert.equal(p.ok, true)
  assert.equal(p.result.source, 'upstream')
  assert.equal(p.result.term, 'mechanism')
  assert.equal(p.result.answer, 'Ky retries idempotent requests.\n', 'share footer stripped, answer kept')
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

// ==== 0.5.0: /brief content source (official upstream Q&A <-> local excerpt) ====

test('POST /brief source=local: excerpt only — askQuestion and fetchImpl never run', async () => {
  const calls = []
  const deps = baseDeps({
    loadIndex: async () => ({ repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 3 }], totalChars: 3 }),
    buildBrief: async (index, root, opts) => { calls.push(opts.lang); return { repo: index.repo, conclusion: 'local c', sections: [] } },
    askQuestion: async () => { calls.push('ASK'); return 'nope' },
    fetchImpl: async () => { calls.push('FETCH'); throw new Error('network must stay silent in local mode') },
  })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().result, { kind: 'local', source: 'local', note: null, provider: null, brief: { repo: 'acme/widgets', conclusion: 'local c', sections: [] } })
  assert.deepEqual(calls, ['zh'], 'local mode runs buildBrief once with the panel language and never touches upstream')
  assert.equal(deps._locks.size, 0, 'brief stays read-only: no fetch mutex either way')
})

test('POST /brief source=local ignores a warm wiki.zh.md cache', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-brief-src-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true })
  const ZH = ['一句话：Ky 是极简 HTTP 客户端。', '', '## 1. 一句话定位 + 它解决什么问题', '正文一。', '', '## 2. 核心理念 / 为什么这么设计', '正文二。'].join('\n')
  await fs.writeFile(path.join(root, 'acme__widgets', 'wiki.zh.md'), '<!-- dsh-deepwiki-brief-zh pv=' + BRIEF_ZH_PROMPT_VERSION + ' fetchedAt=2026-01-18T00:00:00.000Z -->\n' + ZH, 'utf8')
  let asks = 0
  const deps = baseDeps({
    cacheRoot: root,
    loadIndex: async () => ({ repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 3 }], totalChars: 3 }),
    buildBrief: async () => ({ repo: 'acme/widgets', conclusion: 'local c', sections: [] }),
    askQuestion: async () => { asks++; return ZH },
  })
  const off = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets' } }))
  assert.equal(off.json().result.source, 'cache', 'official mode still serves the cached Chinese brief')
  const loc = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))
  assert.equal(loc.json().result.kind, 'local')
  assert.equal(loc.json().result.note, null, 'an explicit local choice is not a fallback, so no note')
  assert.equal(loc.json().result.brief.conclusion, 'local c', 'local mode must not serve the cached upstream document')
  assert.equal(asks, 0)
})

test('POST /brief source: missing, empty, null or bogus values stay on the official pipeline', async () => {
  for (const body of [{ repo: 'acme/widgets' }, { repo: 'acme/widgets', source: '' }, { repo: 'acme/widgets', source: null }, { repo: 'acme/widgets', source: 'garbage' }, { repo: 'acme/widgets', source: 42 }]) {
    let asks = 0
    const deps = baseDeps({
      loadIndex: async () => ({ repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [], totalChars: 0 }),
      buildBrief: async () => ({ repo: 'acme/widgets', conclusion: 'local c', sections: [] }),
      askQuestion: async () => { asks++; throw new McpError('transient', 'HTTP 500') },
    })
    const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body }))
    assert.equal(asks, 1, JSON.stringify(body) + ' must still attempt the upstream path')
    assert.ok(String(res.json().result.note).includes('中文速览生成失败'), 'fallback note still explains the failure')
  }
})

test('POST /brief source=local still needs the cache: unfetched repo is 404 NO_CACHE', async () => {
  const deps = baseDeps({ loadIndex: async () => null })
  const res = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))
  assert.equal(res.statusCode, 404)
  assert.equal(res.json().error.code, 'NO_CACHE')
})

// ==== 0.6.0: 本地摘录跟随界面语言（宿主模型 / DeepL 翻译 + 译文缓存） ====

const NL = String.fromCharCode(10);
const FENCE = '```';
const TR_CFG = (over = {}) => ({ ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000, aiProvider: 'deepl', translateProvider: 'hosted', translateModel: 'auto', translateTimeoutMs: 60000, ...over });
const TR_INDEX = { repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 3 }], totalChars: 3 };
const TR_EN_BODY = 'It wraps fetch.' + NL + NL + FENCE + 'js' + NL + "import ky from 'ky'" + NL + FENCE;
const TR_ZH_BODY = '它封装了 fetch。' + NL + NL + FENCE + 'js' + NL + "import ky from 'ky'" + NL + FENCE;
const trBrief = () => ({ repo: 'acme/widgets', conclusion: 'Ky is a tiny HTTP client.', sections: [{ n: 1, title: '一句话定位', body: TR_EN_BODY, pages: ['Overview'] }] });

async function tempCacheDir(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-brief-tr-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true });
  return root;
}

test('local + hosted: excerpt translated once, cached, cache served, force re-translates', async (t) => {
  const root = await tempCacheDir(t);
  let tr = 0;
  let noTranslate = false;
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    askQuestion: async () => { throw new Error('local mode must never hit the official Q&A') },
    translateSegments: async (opts) => {
      if (noTranslate) throw new Error('cached translation must be reused');
      tr++;
      assert.deepEqual(opts.segments, ['Ky is a tiny HTTP client.', TR_EN_BODY]);
      assert.equal(opts.provider, 'deepl-free', 'the 0.7 panel option forces DeepL past the legacy enum');
      assert.equal(opts.model, 'auto');
      return { translated: ['Ky 是极简 HTTP 客户端。', TR_ZH_BODY], provider: 'deepseek/deepseek-flash', reason: null };
    },
  });
  const first = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(first.source, 'local-zh');
  assert.equal(first.note, null, 'a successful translation is not a fallback');
  assert.equal(first.provider, 'deepseek/deepseek-flash');
  assert.equal(first.brief.conclusion, 'Ky 是极简 HTTP 客户端。');
  assert.equal(first.brief.sections[0].body.startsWith('它封装了 fetch。'), true);
  assert.equal(tr, 1);
  assert.equal(deps._locks.size, 0, 'translation still never takes the fetch mutex');
  const saved = JSON.parse(await fs.readFile(path.join(root, 'acme__widgets', 'brief.local-zh.json'), 'utf8'));
  assert.equal(saved.fetchedAt, TR_INDEX.fetchedAt);
  assert.equal(saved.provider, 'deepseek/deepseek-flash');
  assert.deepEqual(saved.originals, ['Ky is a tiny HTTP client.', TR_EN_BODY]);
  assert.deepEqual(saved.segments, [first.brief.conclusion, first.brief.sections[0].body]);
  noTranslate = true;
  const again = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(again.source, 'local-cache');
  assert.equal(again.provider, 'deepseek/deepseek-flash');
  assert.equal(again.brief.conclusion, 'Ky 是极简 HTTP 客户端。', 'cache must fill the card body');
  assert.equal(tr, 1, 'second call is cache-only');
  noTranslate = false;
  const forced = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local', force: true } }))).json().result;
  assert.equal(forced.source, 'local-zh');
  assert.equal(tr, 2, 'force skips the translation cache');
});

test('local + hosted: stale translation cache is ignored after a refresh', async (t) => {
  const root = await tempCacheDir(t);
  await fs.writeFile(path.join(root, 'acme__widgets', 'brief.local-zh.json'), JSON.stringify({
    fetchedAt: '2020-01-01T00:00:00.000Z', provider: 'old/x', originals: ['a'], segments: ['甲'],
  }), 'utf8');
  let tr = 0;
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    translateSegments: async () => { tr++; return { translated: ['Ky 是极简 HTTP 客户端。', TR_ZH_BODY], provider: 'deepseek/deepseek-chat', reason: null }; },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local-zh');
  assert.equal(tr, 1, 'a cache bound to another fetchedAt must not serve stale text');
});

test('local + hosted: drifted cache segments (page text changed) re-translate instead of misaligning', async (t) => {
  const root = await tempCacheDir(t);
  await fs.writeFile(path.join(root, 'acme__widgets', 'brief.local-zh.json'), JSON.stringify({
    fetchedAt: TR_INDEX.fetchedAt, provider: 'deepseek/deepseek-chat',
    originals: ['totally different english'], segments: ['对不上'],
  }), 'utf8');
  let tr = 0;
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    translateSegments: async () => { tr++; return { translated: ['Ky 是极简 HTTP 客户端。', TR_ZH_BODY], provider: 'p/m', reason: null }; },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(tr, 1, 'originals must match segment-for-segment before the cache is trusted');
  assert.equal(res.source, 'local-zh');
});

test('local translation failures fall back to the English excerpt with an explanatory note', async (t) => {
  const root = await tempCacheDir(t);
  const reasons = [
    ['llm-unavailable', '宿主未提供模型服务（ctx.llm 不可用），已回退英文原文'],
    ['no-host-model', '宿主没有已配置的模型，已回退英文原文'],
    ['no-deepl-key', '没有读到 DEEPL_API_KEY，已回退英文原文'],
    ['deepl-http-429', 'DeepL 免费额度已用尽，已回退英文原文'],
    ['stream-aborted', '翻译超时或被中断，已回退英文原文'],
  ];
  for (const [reason, expected] of reasons) {
    const deps = baseDeps({
      cacheRoot: root,
      getConfig: () => TR_CFG(),
      loadIndex: async () => TR_INDEX,
      buildBrief: async () => trBrief(),
      translateSegments: async () => ({ translated: null, provider: null, reason }),
    });
    const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
    assert.equal(res.source, 'local', reason + ' must present the excerpt, never an empty card');
    assert.equal(res.note, expected);
    assert.equal(res.provider, null);
    assert.equal(res.brief.conclusion, 'Ky is a tiny HTTP client.', 'English original preserved');
  }
  const files = await fs.readdir(path.join(root, 'acme__widgets'));
  assert.equal(files.includes('brief.local-zh.json'), false, 'a failed translation must not be cached');
});

test('the fallback note carries the host failure code, so one screenshot is enough', async (t) => {
  const root = await tempCacheDir(t);
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    translateSegments: async () => ({ translated: null, provider: 'deepseek/deepseek-flash', reason: 'stream-error UNKNOWN: message.content.flatMap is not a function' }),
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local');
  assert.equal(res.note, '模型返回错误（UNKNOWN: message.content.flatMap is not a function），已回退英文原文');
});

test('local translation whose code block drifted is rejected outright', async (t) => {
  const root = await tempCacheDir(t);
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    translateSegments: async () => ({ translated: ['Ky 是极简 HTTP 客户端。', '它封装了 fetch。' + NL + NL + FENCE + 'js' + NL + "import ky from 'ky' // 导入" + NL + FENCE], provider: 'p/m', reason: null }),
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local');
  assert.equal(res.note, '译文里的代码块与原文不一致，已回退英文原文');
  assert.equal(res.brief.sections[0].body, TR_EN_BODY, 'code must stay verbatim');
});

test('local + translateProvider=auto (default) never calls a model — 0.5.0 behaviour intact', async () => {
  const deps = baseDeps({
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    translateSegments: async () => { throw new Error('auto must not translate') },
    fetchImpl: async () => { throw new Error('auto must not touch the network') },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.deepEqual(res, { kind: 'local', source: 'local', note: null, provider: null, brief: { repo: 'acme/widgets', conclusion: 'Ky is a tiny HTTP client.', sections: [{ n: 1, title: '一句话定位', body: TR_EN_BODY, pages: ['Overview'] }] } });
});

test('local + EN panel language never translates', async () => {
  const deps = baseDeps({
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async (index, root, opts) => { assert.equal(opts.lang, 'en'); return trBrief(); },
    translateSegments: async () => { throw new Error('EN brief already matches the cached page language') },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', lang: 'en', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local');
  assert.equal(res.note, null);
});

test('local + hosted with nothing translatable says so instead of failing', async () => {
  const deps = baseDeps({
    getConfig: () => TR_CFG(),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => ({ repo: 'acme/widgets', conclusion: '', sections: [{ n: 1, title: 'x', body: null }] }),
    translateSegments: async () => { throw new Error('nothing to send') },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local');
  assert.equal(res.note, '缓存里没有可翻译的内容');
});

test('local mode still never touches wiki.zh.md or the official pipeline', async (t) => {
  const root = await tempCacheDir(t);
  await fs.writeFile(path.join(root, 'acme__widgets', 'wiki.zh.md'), '<!-- dsh-deepwiki-brief-zh pv=' + BRIEF_ZH_PROMPT_VERSION + ' fetchedAt=2026-01-18T00:00:00.000Z -->' + NL + '一句话：上游产物。', 'utf8');
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => TR_CFG({ translateProvider: 'deepl-free' }),
    loadIndex: async () => TR_INDEX,
    buildBrief: async () => trBrief(),
    askQuestion: async () => { throw new Error('official Q&A must stay out of local mode') },
    readEnv: () => 'k',
    translateSegments: async (opts) => { assert.equal(opts.provider, 'deepl-free'); return { translated: opts.segments.map((s) => '中' + s), provider: 'deepl-free', reason: null }; },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(res.source, 'local-zh');
  assert.equal(res.provider, 'deepl-free');
  assert.equal(res.brief.conclusion, '中Ky is a tiny HTTP client.');
});

test('GET llm-models flattens ctx.llm providers and reports the DeepL key', async () => {
  const deps = baseDeps({
    getConfig: () => TR_CFG(),
    getLLM: async () => ({
      listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }, { id: 'pi' }],
      listModels: async (p) => (p === 'deepseek' ? [{ id: 'deepseek-chat', name: 'Chat' }, { id: 'nope' }] : [{ id: 'gpt-4o-mini' }]),
    }),
    readEnv: (k) => (k === 'DEEPL_API_KEY' ? 'secret' : undefined),
  });
  const res = await call(deps, fakeReq({ url: '/deepwiki/api/llm-models' }));
  assert.equal(res.statusCode, 200);
  const r = res.json().result;
  assert.equal(r.llmReady, true);
  assert.deepEqual(r.models, [
    { provider: 'deepseek', providerName: 'DeepSeek', model: 'deepseek-chat', modelName: 'Chat' },
    { provider: 'deepseek', providerName: 'DeepSeek', model: 'nope', modelName: 'nope' },
    { provider: 'pi', providerName: 'pi', model: 'gpt-4o-mini', modelName: 'gpt-4o-mini' },
  ]);
  assert.equal(r.deeplReady, true);
  assert.deepEqual(r.providers, ['auto', 'hosted', 'deepl-free']);
  assert.deepEqual(r.aiProviders, ['ai', 'deepl', 'off']);
  assert.deepEqual(r.ai, { provider: 'deepl', model: 'auto', timeoutMs: 90000 });
  assert.deepEqual(r.current, { provider: 'hosted', model: 'auto', timeoutMs: 60000 });
});

test('GET llm-models degrades to an empty list when the host has no llm service', async () => {
  const res = await call(baseDeps(), fakeReq({ url: '/deepwiki/api/llm-models' }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().result, {
    llmReady: false, models: [], deeplReady: false,
    providers: ['auto', 'hosted', 'deepl-free'],
    current: { provider: 'auto', model: 'auto', timeoutMs: 60000 },
    ai: { provider: 'off', model: 'auto', timeoutMs: 90000 },
    aiProviders: ['ai', 'deepl', 'off'],
  });

  const boom = baseDeps({ getLLM: async () => { throw new Error('service unavailable') }, readEnv: () => { throw new Error('env blocked') } });
  const r2 = (await call(boom, fakeReq({ url: '/deepwiki/api/llm-models' }))).json().result;
  assert.equal(r2.llmReady, false);
  assert.equal(r2.deeplReady, false);
});

test('POST config accepts the translate keys and validates them', async () => {
  const ok = baseDeps();
  const res = await call(ok, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { translateProvider: 'deepl-free', translateModel: 'pi/gpt-4o-mini', translateTimeoutMs: 30000 } }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().result.saved, { translateProvider: 'deepl-free', translateModel: 'pi/gpt-4o-mini', translateTimeoutMs: 30000 });
  assert.deepEqual(ok._calls.at(-1), ['config', res.json().result.saved]);

  for (const body of [
    { translateProvider: 'google' },
    { translateProvider: 'hosted', translateModel: 'not a model' },
    { translateModel: 42 },
    { translateTimeoutMs: 100 },
    { translateTimeoutMs: 1.5 },
  ]) {
    const deps = baseDeps();
    const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body }));
    assert.equal(bad.statusCode, 400, JSON.stringify(body) + ' must be rejected');
    assert.equal(bad.json().error.code, 'BAD_CONFIG');
    assert.deepEqual(deps._calls, [], 'nothing may be saved for a rejected config');
  }
});

// ==== 0.7.0: 本地摘录 = 看目录 → 检索 → 宿主模型提炼（aiProvider） ====

const AI_INDEX = { repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z', pages: [{ n: 1, title: 'Overview', file: 'pages/01.md', chars: 300 }], totalChars: 300 };
const AI_CFG = (over = {}) => ({ ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000, aiProvider: 'ai', aiModel: 'auto', aiTimeoutMs: 90000, ...over });
const aiExcerpt = () => ({
  repo: 'acme/widgets',
  conclusion: 'Ky is a tiny HTTP client.',
  sections: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, title: 's' + n, body: 'excerpt ' + n })),
});
const aiRun = (over = {}) => ({
  ok: true,
  provider: 'deepseek/deepseek-flash',
  reason: null,
  calls: 2,
  stages: { plan: 'model', write: 'ok', patched: 0, drifted: [], filled: [], missing: [] },
  plan: { heuristic: true, sections: [] },
  sources: [{ n: 1, title: 'Overview' }],
  brief: {
    repo: 'acme/widgets',
    conclusion: 'Ky 是给前端用的极简 HTTP 客户端。',
    sections: [1, 2, 3, 4, 5, 7].map((n) => ({ n, title: 's' + n, body: 'AI ' + n })).concat([{ n: 6, title: 's6', body: null }]),
  },
  ...over,
});

test('local + ai: distilled brief is served with its sources, cached, and cache wins next time', async (t) => {
  const root = await tempCacheDir(t);
  let synths = 0;
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => AI_CFG(),
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => aiExcerpt(),
    getLLM: async () => ({ listModels: async () => [] }),
    askQuestion: async () => { throw new Error('local must never hit the official Q&A') },
    fetchImpl: async () => { throw new Error('synthesis must not touch the network') },
    synthesizeBrief: async (opts) => {
      synths++;
      assert.equal(opts.lang, 'zh');
      assert.equal(opts.timeoutMs, 90000);
      assert.equal(typeof opts.getLLM, 'function');
      return aiRun();
    },
  });
  const first = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(first.source, 'local-ai');
  assert.equal(first.provider, 'deepseek/deepseek-flash');
  assert.deepEqual(first.sources, [{ n: 1, title: 'Overview' }]);
  assert.equal(first.brief.conclusion, 'Ky 是给前端用的极简 HTTP 客户端。');
  assert.equal(first.brief.sections.find((s) => s.n === 6).body, 'excerpt 6', 'a missing section is filled from the excerpt');
  assert.equal(first.note, '有 1 段没能提炼出来，已用原文摘录补齐');
  assert.equal(synths, 1);
  const saved = JSON.parse(await fs.readFile(path.join(root, 'acme__widgets', 'brief.local-ai.json'), 'utf8'));
  assert.equal(saved.fetchedAt, AI_INDEX.fetchedAt);
  assert.equal(saved.lang, 'zh');
  assert.equal(saved.provider, 'deepseek/deepseek-flash');
  assert.deepEqual(saved.sources, [{ n: 1, title: 'Overview' }]);
  const again = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(again.source, 'local-ai-cache');
  assert.equal(again.provider, 'deepseek/deepseek-flash');
  assert.equal(again.note, null, 'a cache hit is not a fallback');
  assert.equal(synths, 1, 'the second read never calls a model');
  const forced = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local', force: true } }))).json().result;
  assert.equal(forced.source, 'local-ai');
  assert.equal(synths, 2, 'force re-distills');
  assert.equal(deps._locks.size, 0, 'synthesis stays read-only: no fetch mutex');
});

test('local + ai: a cache written for another language is not served', async (t) => {
  const root = await tempCacheDir(t);
  await fs.writeFile(path.join(root, 'acme__widgets', 'brief.local-ai.json'), JSON.stringify({
    fetchedAt: AI_INDEX.fetchedAt, lang: 'en', provider: 'p/m', sources: [], key: null,
    brief: { repo: 'acme/widgets', conclusion: 'english one', sections: [{ n: 1, title: 's1', body: 'en body' }] },
  }), 'utf8');
  let synths = 0;
  const deps = baseDeps({
    cacheRoot: root,
    getConfig: () => AI_CFG(),
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => aiExcerpt(),
    synthesizeBrief: async () => { synths++; return aiRun(); },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(synths, 1, 'the zh panel must not read the en cache');
  assert.equal(res.source, 'local-ai');
});

test('local + ai: synthesis failure still returns the excerpt with a note and caches nothing', async (t) => {
  const root = await tempCacheDir(t);
  const cases = [
    ['llm-unavailable', '宿主未提供模型服务（ctx.llm 不可用），已回退本地摘录'],
    ['format-invalid', '模型没有按 7 段格式输出，已回退本地摘录'],
    ['no-material', '从缓存页面里摘不出可用资料，已回退本地摘录'],
    ['stream-error UNKNOWN: flatMap is not a function', '模型返回错误（UNKNOWN: flatMap is not a function），已回退本地摘录'],
    ['finish=error', '模型没有正常结束生成（error），已回退本地摘录'],
  ];
  for (const [reason, note] of cases) {
    let synths = 0;
    const deps = baseDeps({
      cacheRoot: root,
      getConfig: () => AI_CFG(),
      loadIndex: async () => AI_INDEX,
      buildBrief: async () => aiExcerpt(),
      synthesizeBrief: async () => { synths++; return { ok: false, calls: 2, stages: {}, sources: [], provider: null, reason }; },
    });
    const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
    assert.equal(res.source, 'local', reason + ' must fall back to the excerpt');
    assert.equal(res.note, note);
    assert.equal(res.provider, null);
    assert.equal(res.brief.conclusion, 'Ky is a tiny HTTP client.');
    assert.equal('sources' in res, false, 'the fallback payload keeps its 0.6 shape');
    assert.equal(synths, 1);
  }
  const files = await fs.readdir(path.join(root, 'acme__widgets'));
  assert.equal(files.includes('brief.local-ai.json'), false, 'a failed synthesis must not be cached');
});

test('the default config (no ai keys, no legacy keys) means AI synthesis, not the raw excerpt', async () => {
  let synths = 0;
  const deps = baseDeps({
    getConfig: () => ({ ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000 }),
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => aiExcerpt(),
    synthesizeBrief: async () => { synths++; return aiRun({ brief: { repo: 'acme/widgets', conclusion: 'c', sections: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, title: 's' + n, body: 'AI ' + n })) } }); },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(synths, 1);
  assert.equal(res.source, 'local-ai');
  assert.equal(res.note, null);
});

test('0.6 configs migrate: hosted becomes ai, deepl-free becomes deepl, auto becomes off', async () => {
  const mk = (cfg, hits) => baseDeps({
    getConfig: () => cfg,
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => aiExcerpt(),
    synthesizeBrief: async (opts) => { hits.synth.push(opts.model); return aiRun({ brief: { repo: 'acme/widgets', conclusion: 'c', sections: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, title: 's' + n, body: 'AI ' + n })) }, provider: 'deepseek/deepseek-x' }); },
    translateSegments: async (opts) => { hits.tr.push(opts.provider); return { translated: opts.segments.map((s) => '中' + s), provider: 'deepl-free', reason: null }; },
  });
  const hits = { synth: [], tr: [] };
  const hosted = (await call(mk({ translateProvider: 'hosted', translateModel: 'deepseek/deepseek-x' }, hits), fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(hosted.source, 'local-ai', 'a 0.6 hosted translator upgrades to synthesis');
  assert.deepEqual(hits.synth, ['deepseek/deepseek-x'], 'the configured model carries over');
  const dl = (await call(mk({ translateProvider: 'deepl-free' }, hits), fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(dl.source, 'local-zh', 'a 0.6 DeepL user keeps translating');
  assert.deepEqual(hits.tr, ['deepl-free']);
  const off = (await call(mk({ translateProvider: 'auto' }, hits), fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.equal(off.source, 'local', 'auto meant no processing in 0.6 and still means it');
  assert.equal(hits.synth.length, 1, 'off must not call a model');
});

test('aiProvider=off never calls a model and keeps the 0.5.0 payload shape', async () => {
  const deps = baseDeps({
    getConfig: () => AI_CFG({ aiProvider: 'off' }),
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => ({ repo: 'acme/widgets', conclusion: 'c', sections: [] }),
    synthesizeBrief: async () => { throw new Error('off must not synthesize') },
    translateSegments: async () => { throw new Error('off must not translate') },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.deepEqual(res, { kind: 'local', source: 'local', note: null, provider: null, brief: { repo: 'acme/widgets', conclusion: 'c', sections: [] } });
});

test('aiProvider=deepl forces DeepL regardless of the legacy translateProvider enum', async () => {
  const seen = [];
  const deps = baseDeps({
    getConfig: () => AI_CFG({ aiProvider: 'deepl', translateProvider: 'auto' }),
    loadIndex: async () => AI_INDEX,
    buildBrief: async () => trBrief(),
    synthesizeBrief: async () => { throw new Error('deepl mode must not synthesize') },
    translateSegments: async (opts) => { seen.push(opts.provider); return { translated: opts.segments.map((s) => '中' + s), provider: 'deepl-free', reason: null }; },
  });
  const res = (await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/brief', body: { repo: 'acme/widgets', source: 'local' } }))).json().result;
  assert.deepEqual(seen, ['deepl-free'], 'the panel option wins over the invisible legacy key');
  assert.equal(res.source, 'local-zh');
});

test('synthNote explains every synthesis failure in user words', () => {
  assert.equal(synthNote(null), null);
  assert.equal(synthNote(''), null);
  assert.equal(synthNote('format-invalid'), '模型没有按 7 段格式输出，已回退本地摘录');
  assert.equal(synthNote('stream-aborted'), '提炼超时或被中断，已回退本地摘录');
  assert.equal(synthNote('no-host-model'), '宿主没有已配置的模型，已回退本地摘录');
  assert.equal(synthNote('model-unresolved: pi/none'), '设置里指定的模型在宿主不可用（pi/none），已回退本地摘录');
  assert.equal(synthNote('something-new'), 'something-new，已回退本地摘录');
  assert.ok(synthNote('stream-error ' + 'X'.repeat(200)).length < 140, 'the raw detail is truncated');
});

test('mergeWithExcerpt fills only what is missing and marks the borrowed sections', () => {
  const brief = {
    conclusion: '',
    sections: [{ n: 1, body: 'AI 1' }, { n: 2, body: null }, { n: 3, body: '' }],
  };
  const filled = mergeWithExcerpt(brief, aiExcerpt());
  assert.deepEqual(filled, [2, 3]);
  assert.equal(brief.conclusion, 'Ky is a tiny HTTP client.');
  assert.equal(brief.sections[0].body, 'AI 1');
  assert.equal(brief.sections[1].body, 'excerpt 2');
  assert.equal(brief.sections[1].fromExcerpt, true);
  assert.deepEqual(mergeWithExcerpt(null, aiExcerpt()), []);
  assert.deepEqual(mergeWithExcerpt({ conclusion: 'x', sections: [{ n: 1, body: 'y' }] }, null), []);
});

test('POST config accepts and validates the ai keys', async () => {
  const ok = baseDeps();
  const res = await call(ok, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body: { aiProvider: 'ai', aiModel: 'deepseek/deepseek-chat', aiTimeoutMs: 120000 } }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().result.saved, { aiProvider: 'ai', aiModel: 'deepseek/deepseek-chat', aiTimeoutMs: 120000 });
  for (const body of [
    { aiProvider: 'openai' },
    { aiModel: 'not a model' },
    { aiModel: 42 },
    { aiTimeoutMs: 1000 },
    { aiTimeoutMs: 1.5 },
  ]) {
    const deps = baseDeps();
    const bad = await call(deps, fakeReq({ method: 'POST', url: '/deepwiki/api/config', body }));
    assert.equal(bad.statusCode, 400, JSON.stringify(body) + ' must be rejected');
    assert.equal(bad.json().error.code, 'BAD_CONFIG');
    assert.deepEqual(deps._calls, [], 'nothing may be saved for a rejected config');
  }
});

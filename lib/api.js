// lib/api.js — the panel's JSON API dispatcher (phase 2). createHandler(deps)
// is a pure factory: route logic here is fully offline-testable with fake
// deps; index.js wires the real ones (cacheRoot, configEditor, mutex).
// Envelope follows the host convention: {ok:true,result} / {ok:false,
// error:{code,message}}; business failures map to 400, upstream to 502,
// in-flight to 409, everything else 500.

import {
  listRepos as listReposDefault,
  deleteRepo as deleteRepoDefault,
  cleanupRepos as cleanupReposDefault,
  ManageError,
} from './manage.js';
import { fetchWiki as fetchWikiDefault, loadIndex as loadIndexDefault } from './cache.js';
import { McpError, askQuestion as askQuestionDefault } from './mcp.js';
import { searchPages as searchPagesDefault } from './search.js';
import {
  buildBrief as buildBriefDefault,
  buildZhPrompt,
  parseZhBrief,
  readZhBrief,
  writeZhBrief,
} from './brief.js';

const BODY_LIMIT = 1024 * 1024; // the panel sends tiny JSON objects
const CLEANUP_KEY = '@@cleanup';

export class ApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(text);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new ApiError('BODY_TOO_LARGE', 413, 'request body too large (max 1MB)');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    return parsed;
  } catch {
    throw new ApiError('BAD_JSON', 400, 'request body must be a JSON object');
  }
}

// repo grammar is enforced inside manage/fetchWiki too, but validate before
// any I/O so BAD_REPO never touches disk (same ruling as lib/tools.js).
const REPO_RE = /^([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)$/;
function validRepo(repo) {
  if (typeof repo !== 'string' || /[\r\n]/.test(repo) || !REPO_RE.test(repo)) return false;
  const parts = repo.split('/');
  return parts.length === 2 && parts.every((p) => !p.startsWith('.'));
}

// lib/search.js is line-AND over ALL terms, so a full question would usually
// match nothing. Evidence search therefore uses ONE distinctive token: the
// longest latin [a-z0-9] word that is neither a stopword nor trivially short
// (skill/SKILL.md 追问模式 makes the same ruling for the agent tool).
const STOPWORDS = new Set([
  'what', 'when', 'where', 'which', 'while', 'about', 'after', 'before', 'across', 'because',
  'between', 'could', 'does', 'doing', 'down', 'from', 'have', 'having', 'here', 'into',
  'itself', 'just', 'more', 'most', 'much', 'must', 'need', 'only', 'other', 'over', 'same',
  'should', 'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'those', 'used', 'user', 'uses', 'using', 'want', 'were', 'what', 'when', 'which',
  'with', 'without', 'would', 'your', 'will', 'shall', 'maybe', 'please', 'explain', 'tells',
  'telling', 'known', 'knows', 'think', 'works', 'work', 'working', 'way', 'make', 'makes',
  'making', 'take', 'takes', 'get', 'gets', 'got', 'like', 'long', 'many', 'mean', 'means',
  'does', 'diff', 'done', 'each', 'even', 'ever', 'every', 'also', 'any', 'anyway',
]);
export function distinctiveTerm(question) {
  let best = null;
  for (const w of String(question ?? '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 4 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    if (!best || w.length > best.length) best = w;
  }
  return best;
}

function mapError(err) {
  if (err instanceof ApiError) return { status: err.status, code: err.code, message: err.message };
  if (err instanceof ManageError) {
    const status = err.code === 'NO_CACHE' ? 404 : err.code === 'BAD_REPO' || err.code === 'BAD_MODE' ? 400 : 500;
    return { status, code: err.code, message: err.message };
  }
  if (err instanceof McpError) {
    if (err.kind === 'not-indexed') return { status: 400, code: 'NOT_INDEXED', message: err.message };
    return { status: 502, code: 'UPSTREAM', message: err.message };
  }
  if (err instanceof Error && /^wiki too large:/.test(err.message)) {
    return { status: 400, code: 'TOO_LARGE', message: err.message };
  }
  return { status: 500, code: 'INTERNAL', message: (err && err.message) || String(err) };
}

/**
 * @param {object} deps {
 *   prefix, cacheRoot, version,
 *   getConfig(): {ttlDays,pageMaxChars,askTimeoutMs},
 *   defaults, ranges,
 *   listRepos?, deleteRepo?, cleanupRepos?, fetchWiki?,  // override in tests
 *   loadIndex?, buildBrief?, searchPages?, askQuestion?, // override in tests
 *   acquireFetch(key), releaseFetch(key),
 *   saveConfig(patch), fetchImpl?, maxTotalChars?, now?
 * }
 */
export function createHandler(deps) {
  const {
    prefix = '/deepwiki/api',
    cacheRoot,
    version = '0.0.0',
    getConfig,
    defaults = {},
    ranges = {},
    acquireFetch = () => true,
    releaseFetch = () => {},
    saveConfig,
    fetchImpl,
    maxTotalChars = 4000000,
    now = Date.now,
    listRepos = listReposDefault,
    deleteRepo = deleteRepoDefault,
    cleanupRepos = cleanupReposDefault,
    fetchWiki = fetchWikiDefault,
    loadIndex = loadIndexDefault,
    buildBrief = buildBriefDefault,
    searchPages = searchPagesDefault,
    askQuestion = askQuestionDefault,
  } = deps;

  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://dsh.internal');
    const sub = url.pathname.startsWith(prefix)
      ? url.pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '')
      : '';
    const method = req.method ?? 'GET';
    try {
      if (method === 'GET' && sub === 'repos') {
        const cfg = getConfig();
        const repos = await listRepos(cacheRoot, { ttlDays: cfg.ttlDays, now });
        sendJson(res, 200, {
          ok: true,
          result: {
            repos,
            dataDir: cacheRoot,
            ttlDays: cfg.ttlDays,
            pageMaxChars: cfg.pageMaxChars,
            askTimeoutMs: cfg.askTimeoutMs,
            version,
            totalBytes: repos.reduce((s, r) => s + (r.bytes || 0), 0),
          },
        });
        return;
      }
      if (method === 'GET' && sub === 'config') {
        sendJson(res, 200, {
          ok: true,
          result: { current: getConfig(), defaults, ranges, dataDir: cacheRoot },
        });
        return;
      }
      if (method === 'POST' && sub === 'fetch') {
        const body = await readBody(req);
        const repo = body.repo;
        if (!validRepo(repo)) throw new ApiError('BAD_REPO', 400, `expected owner/repo, got ${JSON.stringify(String(repo ?? ''))}`);
        if (!acquireFetch(repo)) throw new ApiError('IN_FLIGHT', 409, `a fetch for ${repo} is already running`);
        try {
          const cfg = getConfig();
          const out = await fetchWiki(repo, {
            cacheRoot,
            ttlDays: cfg.ttlDays,
            refresh: body.refresh === true,
            maxTotalChars,
            fetchImpl,
            now,
          });
          // structure.txt can be megabytes; the panel only needs the summary.
          sendJson(res, 200, {
            ok: true,
            result: {
              repo: out.repo,
              fromCache: out.fromCache,
              fresh: out.fresh,
              pageCount: out.pageCount,
              totalChars: out.totalChars,
              splitFailed: out.splitFailed,
              fetchedAt: out.fetchedAt,
              ageDays: out.ageDays,
            },
          });
        } finally {
          releaseFetch(repo);
        }
        return;
      }
      if (method === 'POST' && sub === 'delete') {
        const body = await readBody(req);
        const repo = body.repo;
        if (!validRepo(repo)) throw new ApiError('BAD_REPO', 400, `expected owner/repo, got ${JSON.stringify(String(repo ?? ''))}`);
        if (!acquireFetch(repo)) throw new ApiError('IN_FLIGHT', 409, `a fetch for ${repo} is already running`);
        try {
          await deleteRepo(cacheRoot, repo);
          sendJson(res, 200, { ok: true, result: { repo, deleted: true } });
        } finally {
          releaseFetch(repo);
        }
        return;
      }
      if (method === 'POST' && sub === 'cleanup') {
        const body = await readBody(req);
        const mode = body.mode;
        if (mode !== 'expired' && mode !== 'all') throw new ApiError('BAD_MODE', 400, `unknown cleanup mode: ${String(mode)}`);
        if (!acquireFetch(CLEANUP_KEY)) throw new ApiError('IN_FLIGHT', 409, 'another fetch or cleanup is running');
        try {
          const cfg = getConfig();
          const result = await cleanupRepos(cacheRoot, { mode, ttlDays: cfg.ttlDays, now });
          sendJson(res, 200, { ok: true, result });
        } finally {
          releaseFetch(CLEANUP_KEY);
        }
        return;
      }
      if (method === 'POST' && sub === 'config') {
        const body = await readBody(req);
        const keys = ['ttlDays', 'pageMaxChars', 'askTimeoutMs'];
        const patch = {};
        for (const key of keys) {
          if (!(key in body)) continue;
          const value = body[key];
          const [lo, hi] = ranges[key] ?? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
          if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isFinite(value) || value < lo || value > hi) {
            throw new ApiError('BAD_CONFIG', 400, `${key} must be an integer in [${lo}, ${hi}]`);
          }
          patch[key] = value;
        }
        if (Object.keys(patch).length === 0) throw new ApiError('NO_FIELDS', 400, 'no known config fields in body');
        await saveConfig(patch);
        sendJson(res, 200, { ok: true, result: { saved: patch, restart: true } });
        return;
      }
      if (method === 'POST' && sub === 'brief') {
        const body = await readBody(req);
        const repo = body.repo;
        if (!validRepo(repo)) throw new ApiError('BAD_REPO', 400, `expected owner/repo, got ${JSON.stringify(String(repo ?? ''))}`);
        const lang = body.lang === 'en' ? 'en' : 'zh';
        const force = body.force === true;
        // 0.5.0: the panel can switch where the brief comes from. 'local' = the
        // offline excerpt from the cached pages (lib/brief.js, zero network, and
        // it ignores wiki.zh.md too, because that file IS upstream prose);
        // 'official' (default, and what any other value normalizes to) keeps the
        // 0.3 pipeline: cached Chinese brief -> one upstream ask -> local fallback.
        const mode = body.source === 'local' ? 'local' : 'official';
        // Read-only over the cache: no fetch mutex (a refresh may run meanwhile).
        const index = await loadIndex(cacheRoot, repo);
        if (!index) throw new ApiError('NO_CACHE', 404, `no cached wiki for ${repo} — fetch it first`);
        const respondLocal = async (note) => {
          const brief = await buildBrief(index, cacheRoot, { now, lang });
          sendJson(res, 200, { ok: true, result: { kind: 'local', source: 'local', note: note ?? null, brief } });
        };
        if (mode === 'local') {
          await respondLocal(null);
          return;
        }
        if (lang === 'zh') {
          let markdown = force ? null : await readZhBrief(index, cacheRoot);
          let source = 'cache';
          if (!markdown) {
            const cfg = getConfig();
            try {
              // single upstream attempt, same ruling as /ask (no callToolWithRetry)
              markdown = await askQuestion(repo, buildZhPrompt(repo), { timeoutMs: cfg.askTimeoutMs, fetchImpl });
              source = 'upstream';
            } catch (err) {
              const mapped = mapError(err);
              if (mapped.code !== 'UPSTREAM' && mapped.code !== 'NOT_INDEXED') throw err;
              await respondLocal('中文速览生成失败（' + mapped.message + '），已回退本地摘录');
              return;
            }
          }
          const parsed = parseZhBrief(markdown, index, { now });
          if (parsed) {
            if (source === 'upstream') await writeZhBrief(index, cacheRoot, markdown);
            sendJson(res, 200, { ok: true, result: { kind: 'zh', source, note: null, brief: parsed } });
            return;
          }
          await respondLocal('上游返回未按 7 段格式组织，已回退本地摘录');
          return;
        }
        await respondLocal(null);
        return;
      }
      if (method === 'POST' && sub === 'ask') {
        const body = await readBody(req);
        const repo = body.repo;
        if (!validRepo(repo)) throw new ApiError('BAD_REPO', 400, `expected owner/repo, got ${JSON.stringify(String(repo ?? ''))}`);
        const question = String(body.question ?? '').trim();
        if (question.length < 2) throw new ApiError('BAD_QUESTION', 400, 'question is too short');
        // Ruling: follow-up Q&A answers from the LOCAL cache first (NO_CACHE ->
        // 404, never silently hitting the network for an unfetched repo).
        const index = await loadIndex(cacheRoot, repo);
        if (!index) throw new ApiError('NO_CACHE', 404, `no cached wiki for ${repo} — fetch it first`);
        const term = distinctiveTerm(question);
        let evidence = [];
        if (term) {
          const found = await searchPages(index, cacheRoot, term, { limit: 3, contextLines: 1, maxOutChars: 1600 });
          evidence = found.hits.map((h) => ({ n: h.n, title: h.title, snippet: h.snippet }));
        }
        const cfg = getConfig();
        let answer = null;
        let note = null;
        try {
          // single attempt, no callToolWithRetry (same ruling as deepwiki_ask)
          answer = await askQuestion(repo, question, { timeoutMs: cfg.askTimeoutMs, fetchImpl });
        } catch (err) {
          const mapped = mapError(err);
          note = mapped.message;
          if (mapped.code === 'UPSTREAM' || mapped.code === 'NOT_INDEXED') {
            // degrade to the local evidence instead of failing the panel turn
          } else {
            throw err;
          }
        }
        sendJson(res, 200, {
          ok: true,
          result: {
            repo,
            question,
            term,
            source: answer != null ? 'upstream' : 'local',
            answer,
            evidence,
            note,
            fetchedAt: index.fetchedAt,
          },
        });
        return;
      }
      sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `no deepwiki api route: ${method} ${sub || '/'}` } });
    } catch (err) {
      const mapped = mapError(err);
      sendJson(res, mapped.status, { ok: false, error: { code: mapped.code, message: mapped.message } });
    }
  };
}

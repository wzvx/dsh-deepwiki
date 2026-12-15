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
  briefSegments as briefSegmentsDefault,
  buildZhPrompt,
  parseZhBrief,
  readLocalAi as readLocalAiDefault,
  readLocalZh as readLocalZhDefault,
  readZhBrief,
  stripUpstreamFooter,
  writeLocalAi as writeLocalAiDefault,
  writeLocalZh as writeLocalZhDefault,
  writeZhBrief,
} from './brief.js';
import {
  SYNTH_PROVIDERS,
  normalizeSynthConfig,
  synthesizeBrief as synthesizeBriefDefault,
} from './synthesize.js';
import {
  TRANSLATE_DEFAULTS,
  TRANSLATE_PROVIDERS,
  codeBlocksPreserved,
  needsTranslation,
  translateSegments as translateSegmentsDefault,
} from './translate.js';

const BODY_LIMIT = 1024 * 1024; // the panel sends tiny JSON objects
const CLEANUP_KEY = '@@cleanup';
const TRANSLATE_MODEL_RE = /^[A-Za-z0-9._:/@-]{1,120}$/;
// 翻译超时即使调用方忘了给 ranges 也必须有硬上界：面板一条坏配置不该让请求挂死。
const HARD_CONFIG_BOUNDS = { translateTimeoutMs: [5000, 300000], aiTimeoutMs: [5000, 300000] };
const MAX_LLM_MODELS = 300;

/** 配置里的翻译字段归一：非法值一律退回默认，路由与面板共用同一份判定。 */
export function normalizeTranslateConfig(cfg) {
  const src = cfg || {};
  const provider = TRANSLATE_PROVIDERS.includes(src.translateProvider) ? src.translateProvider : TRANSLATE_DEFAULTS.provider;
  const model = typeof src.translateModel === 'string' && TRANSLATE_MODEL_RE.test(src.translateModel.trim())
    ? src.translateModel.trim()
    : TRANSLATE_DEFAULTS.model;
  const timeoutMs = Number.isInteger(src.translateTimeoutMs) && src.translateTimeoutMs >= 5000 && src.translateTimeoutMs <= 300000
    ? src.translateTimeoutMs
    : 60000;
  return { provider, model, timeoutMs };
}

/** 失败原因 → 面板可见的中文说明（英文界面下 note 仍走服务端文案，与 0.5.0 一致）。 */
export function translateNote(reason) {
  const r = String(reason || '');
  if (!r || r === 'provider-auto') return null;
  if (r.startsWith('deepl-http-')) {
    const code = r.slice('deepl-http-'.length);
    const why = (code === '401' || code === '403') ? '密钥无效' : code === '429' ? '免费额度已用尽' : 'HTTP ' + code;
    return 'DeepL ' + why + '，已回退英文原文';
  }
  const table = [
    ['stream-error', '模型返回错误'],
    ['stream-aborted', '翻译超时或被中断'],
    ['stream-failed', '模型调用失败'],
    ['model-list-failed', '读取宿主模型列表失败'],
    ['model-unresolved', '设置里指定的翻译模型在宿主不可用'],
    ['finish', '模型没有正常结束生成'],
    ['llm-unavailable', '宿主未提供模型服务（ctx.llm 不可用）'],
    ['no-host-model', '宿主没有已配置的模型'],
    ['no-deepl-key', '没有读到 DEEPL_API_KEY'],
    ['deepl-failed', 'DeepL 请求失败'],
    ['fetch-unavailable', '当前环境无法发起网络请求'],
    ['segment-count-mismatch', '返回的分段数与原文不一致'],
    ['empty-segment', '返回里有空段落'],
    ['nothing-to-translate', '没有可翻译的正文'],
  ];
  for (const [key, label] of table) {
    if (r !== key && !(r.startsWith(key + ':') || r.startsWith(key + ' ') || r.startsWith(key + '='))) continue;
    // 括号里是原始技术原因：用户可以截图给维护者，省掉一轮「再点一次看看」
    const detail = r.slice(key.length).replace(/^[:=\s]+/, '').replace(/\s+/g, ' ').trim();
    const shown = detail.length > 90 ? detail.slice(0, 90) + '…' : detail;
    return label + (shown ? '（' + shown + '）' : '') + '，已回退英文原文';
  }
  return r + '，已回退英文原文';
}

/** 提炼失败原因 → 面板可见说明（0.7.0）。技术原因留在括号里，便于截图报障。 */
export function synthNote(reason) {
  const r = String(reason || '');
  if (!r) return null;
  const table = [
    ['no-pages', '缓存里没有页面'],
    ['no-material', '从缓存页面里摘不出可用资料'],
    ['format-invalid', '模型没有按 7 段格式输出'],
    ['stream-error', '模型返回错误'],
    ['stream-aborted', '提炼超时或被中断'],
    ['stream-failed', '模型调用失败'],
    ['model-list-failed', '读取宿主模型列表失败'],
    ['model-unresolved', '设置里指定的模型在宿主不可用'],
    ['finish', '模型没有正常结束生成'],
    ['llm-unavailable', '宿主未提供模型服务（ctx.llm 不可用）'],
    ['no-host-model', '宿主没有已配置的模型'],
  ];
  for (const [key, label] of table) {
    if (r !== key && !(r.startsWith(key + ':') || r.startsWith(key + ' ') || r.startsWith(key + '='))) continue;
    const detail = r.slice(key.length).replace(/^[:=\s]+/, '').replace(/\s+/g, ' ').trim();
    const shown = detail.length > 90 ? detail.slice(0, 90) + '…' : detail;
    return label + (shown ? '（' + shown + '）' : '') + '，已回退本地摘录';
  }
  return r + '，已回退本地摘录';
}

/**
 * 提炼稿与纯摘录稿合并：模型没写出来的段落用摘录回填（0.7.0 的「永不空段」），
 * 返回真正被回填过的小节编号。两份稿子的 sections 都是 1-7。
 */
export function mergeWithExcerpt(brief, excerpt) {
  const filled = [];
  if (!brief || !excerpt) return filled;
  if (!brief.conclusion && excerpt.conclusion) brief.conclusion = excerpt.conclusion;
  for (const s of brief.sections || []) {
    if (s && s.body) continue;
    const from = (excerpt.sections || []).find((x) => x && x.n === s.n && x.body);
    if (!from) continue;
    s.body = from.body;
    s.fromExcerpt = true;
    filled.push(s.n);
  }
  return filled;
}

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
    briefSegments = briefSegmentsDefault,
    readLocalZh = readLocalZhDefault,
    writeLocalZh = writeLocalZhDefault,
    translateSegments = translateSegmentsDefault,
    synthesizeBrief = synthesizeBriefDefault,
    readLocalAi = readLocalAiDefault,
    writeLocalAi = writeLocalAiDefault,
    getLLM,
    readEnv,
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
      if (method === 'GET' && sub === 'llm-models') {
        // 设置面板的翻译模型下拉：ctx.llm 的 provider/model 列表 + DeepL 密钥是否就绪。
        // 探测不到就当没有——面板显示「未检测到宿主模型」，绝不因此报错。
        const models = [];
        let llmReady = false;
        try {
          const llm = typeof getLLM === 'function' ? await getLLM() : undefined;
          if (llm && typeof llm.listProviders === 'function') {
            const providers = (await llm.listProviders()) || [];
            llmReady = providers.length > 0;
            for (const p of providers) {
              if (!p || !p.id || models.length >= MAX_LLM_MODELS) continue;
              if (typeof llm.listModels !== 'function') continue;
              for (const m of (await llm.listModels(p.id)) || []) {
                if (!m || !m.id || models.length >= MAX_LLM_MODELS) break;
                models.push({ provider: p.id, providerName: p.name || p.id, model: m.id, modelName: m.name || m.id });
              }
            }
          }
        } catch {
          /* 无 llm 服务 / 枚举失败 → 空列表 */
        }
        let deeplReady = false;
        try {
          deeplReady = !!(typeof readEnv === 'function' && String(readEnv('DEEPL_API_KEY') ?? '').trim());
        } catch {
          deeplReady = false;
        }
        sendJson(res, 200, {
          ok: true,
          result: {
            llmReady,
            models,
            deeplReady,
            providers: TRANSLATE_PROVIDERS,
            current: normalizeTranslateConfig(getConfig()),
            ai: normalizeSynthConfig(getConfig()),
            aiProviders: SYNTH_PROVIDERS,
          },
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
        const keys = ['ttlDays', 'pageMaxChars', 'askTimeoutMs', 'translateTimeoutMs', 'aiTimeoutMs'];
        const patch = {};
        for (const key of keys) {
          if (!(key in body)) continue;
          const value = body[key];
          const [lo, hi] = ranges[key] ?? HARD_CONFIG_BOUNDS[key] ?? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
          if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isFinite(value) || value < lo || value > hi) {
            throw new ApiError('BAD_CONFIG', 400, `${key} must be an integer in [${lo}, ${hi}]`);
          }
          patch[key] = value;
        }
        // 翻译方式是枚举、模型是 provider/model 字符串——不走整数通道
        if ('translateProvider' in body) {
          if (!TRANSLATE_PROVIDERS.includes(body.translateProvider)) {
            throw new ApiError('BAD_CONFIG', 400, `translateProvider must be one of ${TRANSLATE_PROVIDERS.join(', ')}`);
          }
          patch.translateProvider = body.translateProvider;
        }
        if ('translateModel' in body) {
          const v = typeof body.translateModel === 'string' ? body.translateModel.trim() : '';
          if (v !== 'auto' && !TRANSLATE_MODEL_RE.test(v)) {
            throw new ApiError('BAD_CONFIG', 400, 'translateModel must be "auto" or "provider/model"');
          }
          patch.translateModel = v;
        }
        if ('aiProvider' in body) {
          if (!SYNTH_PROVIDERS.includes(body.aiProvider)) {
            throw new ApiError('BAD_CONFIG', 400, `aiProvider must be one of ${SYNTH_PROVIDERS.join(', ')}`);
          }
          patch.aiProvider = body.aiProvider;
        }
        if ('aiModel' in body) {
          const v = typeof body.aiModel === 'string' ? body.aiModel.trim() : '';
          if (v !== 'auto' && !TRANSLATE_MODEL_RE.test(v)) {
            throw new ApiError('BAD_CONFIG', 400, 'aiModel must be "auto" or "provider/model"');
          }
          patch.aiModel = v;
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
          sendJson(res, 200, { ok: true, result: { kind: 'local', source: 'local', note: note ?? null, provider: null, brief } });
        };
        // 0.6.0：本地摘录跟随界面语言。中文界面 + 设置里启用了翻译方式时，把摘录的分段
        // （一句话结论 + 每节正文）整批译成中文并缓存；英文界面、provider=auto、以及任何
        // 失败路径都回退英文原文 + note——本地摘录永不会因为翻译而变空或卡死。
        // 0.6 的翻译路径。forced 非空时是 0.7 面板的「只翻译」：无视旧 translateProvider 枚举
        // 直接用 DeepL——选了这个选项的人不该被一个界面上已经看不见的旧键卡住。
        const respondLocalTranslated = async (forced) => {
          const tcfg = normalizeTranslateConfig(getConfig());
          const cfg = forced
            ? { provider: forced, model: tcfg.model, timeoutMs: tcfg.timeoutMs }
            : tcfg;
          const brief = await buildBrief(index, cacheRoot, { now, lang });
          const send = (source, note, provider) => sendJson(res, 200, {
            ok: true,
            result: { kind: 'local', source, note: note ?? null, provider: provider ?? null, brief },
          });
          if (!needsTranslation(lang) || cfg.provider === 'auto') return send('local', null, null);
          const slots = briefSegments(brief);
          const originals = slots.map((s) => s.text);
          if (!originals.length) return send('local', '缓存里没有可翻译的内容', null);
          if (!force) {
            const cached = await readLocalZh(index, cacheRoot);
            if (cached
              && cached.originals.length === originals.length
              && cached.originals.every((t, i) => t === originals[i])) {
              slots.forEach((slot, i) => slot.set(cached.segments[i]));
              return send('local-cache', null, cached.provider);
            }
          }
          const result = await translateSegments({
            segments: originals,
            provider: cfg.provider,
            model: cfg.model,
            timeoutMs: cfg.timeoutMs,
            getLLM,
            readEnv,
            fetchImpl,
          });
          if (!result.translated) return send('local', translateNote(result.reason), null);
          // 代码被译了就是事故：宁可给用户英文原文
          if (!codeBlocksPreserved(result.translated, originals)) {
            return send('local', '译文里的代码块与原文不一致，已回退英文原文', null);
          }
          slots.forEach((slot, i) => slot.set(result.translated[i]));
          await writeLocalZh(index, cacheRoot, { originals, segments: result.translated, provider: result.provider, now });
          return send('local-zh', null, result.provider);
        };
        // 0.7.0：本地摘录 = 看目录 → 检索 → 宿主模型提炼。失败绝不空手：缺段用摘录回填，
        // 整篇崩了回退摘录（aiProvider=deepl 时走 0.6 的翻译路径，off 时保持原文）。
        const respondLocalAi = async () => {
          const cfg = normalizeSynthConfig(getConfig());
          if (cfg.provider === 'deepl') return respondLocalTranslated('deepl-free');
          const excerpt = await buildBrief(index, cacheRoot, { now, lang });
          // sources 只在提炼成功时出现：0.6 及更早的响应形状（无 sources 键）保持不变，
          // 旧面板/旧测试不会因为我加了个 null 字段就整包 deepEqual 失败。
          const send = (source, note, provider, brief, pages) => sendJson(res, 200, {
            ok: true,
            result: {
              kind: 'local',
              source,
              note: note ?? null,
              provider: provider ?? null,
              brief,
              ...(pages && pages.length ? { sources: pages } : {}),
            },
          });
          if (cfg.provider === 'off') return send('local', null, null, excerpt, null);
          if (!force) {
            const cached = await readLocalAi(index, cacheRoot, lang);
            if (cached) return send('local-ai-cache', null, cached.provider, cached.brief, cached.sources);
          }
          const run = await synthesizeBrief({
            index,
            cacheRoot,
            lang,
            getLLM,
            model: cfg.model,
            timeoutMs: cfg.timeoutMs,
            now,
          });
          if (!run.ok) return send('local', synthNote(run.reason), null, excerpt, null);
          const filled = mergeWithExcerpt(run.brief, excerpt);
          const note = filled.length
            ? `有 ${filled.length} 段没能提炼出来，已用原文摘录补齐`
            : null;
          await writeLocalAi(index, cacheRoot, lang, {
            brief: run.brief,
            sources: run.sources,
            provider: run.provider,
            plan: run.plan,
            now,
          });
          return send('local-ai', note, run.provider, run.brief, run.sources);
        };
        if (mode === 'local') {
          await respondLocalAi();
          return;
        }
        if (lang === 'zh') {
          let markdown = force ? null : await readZhBrief(index, cacheRoot);
          let source = 'cache';
          if (!markdown) {
            const cfg = getConfig();
            try {
              // single upstream attempt, same ruling as /ask (no callToolWithRetry)
              markdown = stripUpstreamFooter(
                await askQuestion(repo, buildZhPrompt(repo, index), { timeoutMs: cfg.askTimeoutMs, fetchImpl }),
              );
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
          answer = stripUpstreamFooter(
            await askQuestion(repo, question, { timeoutMs: cfg.askTimeoutMs, fetchImpl }),
          );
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

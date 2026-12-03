// 本地摘录的中文翻译（0.6.0）。
//
// 面板「本地摘录」走 buildBrief：零网络、零模型，正文是从 DeepWiki 缓存页里摘的英文
// 段落——中文界面下标题是中文、正文却是英文。本模块只在 source=local 且界面中文时介入，
// 把这批分段（一句话结论 + 每节正文）整体译成中文，让「本地摘录」跟随 DSH 界面语言：
//   auto        不翻译，保持原文（0.5.0 的行为，默认值）
//   hosted      用宿主 ctx.llm 已配置的模型翻译（跟随 DSH 的凭证与模型配置）
//   deepl-free  用 DeepL 免费接口翻译（不需要模型凭证，但要在 DSH_HOME/.env 放
//               DEEPL_API_KEY；没有密钥就静默回退原文，密钥绝不进配置、绝不进日志）
// 任何失败（服务不可用、网络失败、超时、分段数不符、代码块被改动）都回退英文原文并在
// note 里说明原因——面板绝不因为翻译而卡死或变空。lang='en' 时路由压根不调本模块。

export const TRANSLATE_PROVIDERS = ['auto', 'hosted', 'deepl-free'];
export const TRANSLATE_DEFAULTS = { provider: 'auto', model: 'auto', deeplTimeoutMs: 15000 };
export const DEEPL_ENDPOINT = 'https://api-free.deepl.com/v2/translations';

/** 只有中文界面需要翻译：英文界面下本地摘录与缓存页语言一致。 */
export function needsTranslation(lang) {
  return lang === 'zh';
}

function normalizeProvider(value) {
  return TRANSLATE_PROVIDERS.includes(value) ? value : TRANSLATE_DEFAULTS.provider;
}

// LLM 一次调用要返回 N 段，需要不可能在 wiki 正文里出现的分段标记。
export const SEG_MARK = ':::DWSEG:::';

export function buildTranslatePrompt(segments) {
  const body = segments.map((text, i) => SEG_MARK + ' ' + (i + 1) + '\n' + text).join('\n\n');
  return [
    '把下面 ' + segments.length + ' 段英文技术文档翻译成简体中文，输出必须正好 ' + segments.length + ' 段并按原顺序排列。',
    '硬性要求：',
    '- 每段译文前单独一行以 ' + SEG_MARK + ' 开头（不要编号、不要加粗、不要放进代码块），紧跟该段译文。',
    '- 除这 ' + segments.length + ' 个 ' + SEG_MARK + ' 行之外，不要输出任何说明、标题、前言或总结。',
    '- 围栏代码块（三个反引号及其内容）、行内代码、URL、文件路径、命令、标识符、数字一律逐字保留。',
    '- 保持 Markdown 结构（列表、粗体、表格、换行）不变。',
    '- 术语首次出现用「中文（English）」，之后统一中文。',
    '',
    body,
  ].join('\n');
}

/** 切回 count 段；数量不符或空段 -> null（调用方回退原文）。对模型加的空行/空格宽容。 */
export function splitTranslated(text, count) {
  const parts = String(text ?? '').split(new RegExp('^\\s*' + SEG_MARK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\s+\\d+)?\\s*$', 'm')).map((p) => p.trim());
  // 标记行之前常有引导语（「好的」之类）：首元素为空或只有一句引导语时丢掉它。
  if (parts.length === count + 1) parts.shift();
  if (parts.length !== count) return null;
  if (parts.some((p) => !p)) return null;
  return parts;
}

// ---------------------------------------------------------------------------
// 宿主模型（ctx.llm）
// ---------------------------------------------------------------------------

/** 翻译挑便宜快的小模型；命中不了取列表第一个。 */
export function pickAutoModel(models) {
  const list = Array.isArray(models) ? models.filter((m) => m && m.provider && m.id) : [];
  if (!list.length) return null;
  const cheap = list.find((m) => /(flash|lite|mini|turbo|nano|small|free|express|haiku)/i.test(m.id + ' ' + (m.name || '')));
  const chosen = cheap || list[0];
  return { provider: chosen.provider, model: chosen.id };
}

async function collectStream(iterable, signal) {
  let text = '';
  let finish = null;
  for await (const chunk of iterable) {
    if (signal && signal.aborted) break;
    if (!chunk || typeof chunk !== 'object') continue;
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
    else if (chunk.type === 'finish') finish = chunk.reason ?? null;
  }
  return { text, finish };
}

function finishError(finish) {
  if (!finish) return null;
  if (typeof finish === 'string') return finish === 'stop' ? null : 'finish=' + finish;
  // FinishReasonMap 的失败态是 {kind:'aborted'|'error', failure:{message,code}}
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    // failure = {code, message}：把码和消息一起带出去，否则面板上只剩「模型返回错误」，谁都查不出为什么
    const f = finish.failure || {};
    const code = f.code == null ? '' : String(f.code);
    const msg = f.message == null ? '' : String(f.message).replace(/\s+/g, ' ').trim();
    const detail = code && msg ? code + ': ' + msg : code + msg;
    return 'stream-' + finish.kind + (detail ? ' ' + detail.slice(0, 160) : '');
  }
  return null;
}

const MAX_HOST_ATTEMPTS = 2;

/** 宿主适配器把 messages[].content 按内容块数组序列化（llm-deepseek/src/serialize.ts 里全是
 *  content.some/flatMap/filter），传字符串会在适配器内抛错、被包成 finish error，
 *  面板只剩一句「模型返回错误」——所以必须发 [{type:'text',text}]。 */
export function buildHostMessages(prompt) {
  return [{ role: 'user', content: [{ type: 'text', text: String(prompt == null ? '' : prompt) }] }];
}

/** 输出预算：中文大致一字一 token，按原文总字符数估，夹在 1024–8192。 */
export function translateTokenBudget(segments) {
  const total = (Array.isArray(segments) ? segments : []).reduce((n, s) => n + String(s == null ? '' : s).length, 0);
  return Math.min(8192, Math.max(1024, Math.ceil(total)));
}

/** auto 模式的候选路由：便宜模型优先，其余按宿主列表顺序，最多试两条。 */
export function autoCandidates(models) {
  const list = Array.isArray(models) ? models.filter((m) => m && m.provider && m.id) : [];
  if (!list.length) return [];
  const first = pickAutoModel(list);
  const rest = list.map((m) => ({ provider: m.provider, model: m.id })).filter((c) => c.provider !== first.provider || c.model !== first.model);
  return [first].concat(rest).slice(0, MAX_HOST_ATTEMPTS);
}

/** 一次宿主调用：宿主暴露 prepareCall 时走它（由宿主校验路由并补 adapter 默认值），否则直接 stream。 */
async function hostAttempt(llm, target, segments, budget, timeoutMs, signal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs || 60000));
  const messages = buildHostMessages(buildTranslatePrompt(segments));
  try {
    let iterable;
    if (typeof llm.prepareCall === 'function') {
      const prepared = await llm.prepareCall({ provider: target.provider, model: target.model }, controller.signal,
        (controls, model) => {
          const cap = model && Number.isFinite(model.defaultMaxTokens) ? Math.min(model.defaultMaxTokens, budget) : budget;
          return Object.assign({}, controls, { maxTokens: cap });
        });
      iterable = prepared.stream(Object.assign({}, prepared.config, { messages, purpose: 'deepwiki-brief-translation', signal: controller.signal }));
    } else {
      iterable = llm.stream({ provider: target.provider, model: target.model, purpose: 'deepwiki-brief-translation', messages, maxTokens: budget, signal: controller.signal });
    }
    const { text, finish } = await collectStream(iterable, controller.signal);
    return { text, finish, threw: null };
  } catch (error) {
    return { text: '', finish: null, threw: error };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function translateViaHost(opts) {
  const { segments, getLLM, resolveModel, listModels, modelHint, timeoutMs, signal } = opts;
  if (typeof getLLM !== 'function') return { translated: null, provider: null, reason: 'llm-unavailable' };
  let llm = null;
  try { llm = getLLM(); } catch { llm = null; }
  if (!llm || (typeof llm.stream !== 'function' && typeof llm.prepareCall !== 'function')) return { translated: null, provider: null, reason: 'llm-unavailable' };

  let candidates = [];
  try {
    if (modelHint && modelHint !== 'auto' && modelHint.includes('/')) {
      const slash = modelHint.indexOf('/');
      candidates = [{ provider: modelHint.slice(0, slash), model: modelHint.slice(slash + 1) }];
    } else if (typeof listModels === 'function') {
      candidates = autoCandidates(listModels());
    } else if (typeof llm.listProviders === 'function' && typeof llm.listModels === 'function') {
      const all = [];
      for (const p of (await llm.listProviders()) || []) {
        for (const m of (await llm.listModels(p.id)) || []) all.push({ provider: p.id, ...m });
      }
      candidates = autoCandidates(all);
    }
  } catch (error) {
    return { translated: null, provider: null, reason: 'model-list-failed: ' + msgOf(error) };
  }
  if (!candidates.length) return { translated: null, provider: null, reason: 'no-host-model' };
  if (typeof resolveModel === 'function') {
    try { resolveModel({ provider: candidates[0].provider, model: candidates[0].model }); }
    catch (error) { return { translated: null, provider: null, reason: 'model-unresolved: ' + msgOf(error) }; }
  }

  const budget = translateTokenBudget(segments);
  const attempts = Math.min(candidates.length, MAX_HOST_ATTEMPTS);
  for (let i = 0; i < attempts; i += 1) {
    const target = candidates[i];
    const label = target.provider + '/' + target.model;
    const last = i === attempts - 1;
    const attempt = await hostAttempt(llm, target, segments, budget, timeoutMs, signal);
    if (signal && signal.aborted) return { translated: null, provider: label, reason: 'stream-aborted' };
    // 一个字都没吐出来才换下一条候选路由：吐过一半再重跑就是双倍延迟
    if (attempt.threw) {
      const reason = 'stream-failed: ' + msgOf(attempt.threw);
      if (!last && !attempt.text) continue;
      return { translated: null, provider: label, reason };
    }
    const bad = finishError(attempt.finish);
    if (bad) {
      if (!last && !attempt.text) continue;
      return { translated: null, provider: label, reason: bad };
    }
    const translated = splitTranslated(attempt.text, segments.length);
    if (!translated) return { translated: null, provider: label, reason: 'segment-count-mismatch' };
    return { translated, provider: label, reason: null };
  }
  return { translated: null, provider: null, reason: 'no-host-model' };
}

function msgOf(error) {
  return error && error.message ? String(error.message) : String(error);
}

// ---------------------------------------------------------------------------
// DeepL 免费接口
// ---------------------------------------------------------------------------

/** 密钥只从进程环境或 DSH_HOME/.env 读（index.js 注入 readEnv），绝不写进 profile 配置。 */
function readDeeplKey(readEnv) {
  if (typeof readEnv !== 'function') return null;
  try {
    const v = readEnv('DEEPL_API_KEY');
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  } catch { return null; }
}

async function translateViaDeepl(opts) {
  const { segments, fetchImpl, readEnv, endpoint, timeoutMs, signal } = opts;
  if (!readDeeplKey(readEnv)) return { translated: null, provider: 'deepl-free', reason: 'no-deepl-key' };
  if (typeof fetchImpl !== 'function') return { translated: null, provider: 'deepl-free', reason: 'fetch-unavailable' };
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs || TRANSLATE_DEFAULTS.deeplTimeoutMs));
  try {
    const res = await fetchImpl(endpoint || DEEPL_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: 'DeepL-Auth-Key ' + readDeeplKey(readEnv), 'Content-Type': 'application/json' },
      // DeepL 的 text 数组天然按序返回，不需要分段标记
      body: JSON.stringify({ text: segments, target_lang: 'ZH', source_lang: 'EN', preserve_formatting: true }),
      signal: controller.signal,
    });
    if (!res || !res.ok) return { translated: null, provider: 'deepl-free', reason: 'deepl-http-' + (res && res.status ? res.status : 'unknown') };
    const json = await res.json();
    const list = json && Array.isArray(json.translations) ? json.translations : null;
    if (!list || list.length !== segments.length) return { translated: null, provider: 'deepl-free', reason: 'segment-count-mismatch' };
    const translated = list.map((t) => String(t && t.text ? t.text : '').trim());
    if (translated.some((t) => !t)) return { translated: null, provider: 'deepl-free', reason: 'empty-segment' };
    return { translated, provider: 'deepl-free', reason: null };
  } catch (error) {
    return { translated: null, provider: 'deepl-free', reason: 'deepl-failed: ' + msgOf(error) };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

/**
 * 把一组英文分段译成中文。永不抛出：失败一律 {translated:null, reason}。
 * @param {{segments?: string[], provider?: string, model?: string, getLLM?: () => any,
 *          resolveModel?: Function, listModels?: () => any[], fetchImpl?: typeof fetch,
 *          readEnv?: (k: string) => string | undefined, endpoint?: string,
 *          timeoutMs?: number, signal?: AbortSignal}} opts
 * @returns {Promise<{translated: string[] | null, provider: string | null, reason: string | null}>}
 */
export async function translateSegments(opts = {}) {
  const raw = Array.isArray(opts.segments) ? opts.segments : [];
  const segments = raw.filter((s) => typeof s === 'string' && s.trim());
  if (!segments.length) return { translated: null, provider: null, reason: 'nothing-to-translate' };
  // 有空段就没法按序回填，直接回退原文，别把语义错位的内容呈现给用户
  if (segments.length !== raw.length) return { translated: null, provider: null, reason: 'empty-segment' };
  const provider = normalizeProvider(opts.provider);
  if (provider === 'auto') return { translated: null, provider: null, reason: 'provider-auto' };
  if (provider === 'deepl-free') {
    return translateViaDeepl({
      segments,
      fetchImpl: opts.fetchImpl,
      readEnv: opts.readEnv,
      endpoint: opts.endpoint,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
    });
  }
  return translateViaHost({
    segments,
    getLLM: opts.getLLM,
    resolveModel: opts.resolveModel,
    listModels: opts.listModels,
    modelHint: opts.model,
    timeoutMs: opts.timeoutMs,
    signal: opts.signal,
  });
}

/**
 * 保真校验：译文里的代码块必须与原文逐字一致，否则整篇不采用。正文译得好不好交给模型，
 * 代码被翻译就是事故（用户照着跑不起来的命令没有意义）。
 * @param {string[] | null} translated @param {string[]} originals
 */
export function codeBlocksPreserved(translated, originals) {
  if (!Array.isArray(translated) || !Array.isArray(originals)) return true;
  if (translated.length !== originals.length) return false;
  const fences = (text) => String(text).split('```').filter((_, i) => i % 2 === 1).map((b) => b.trim());
  return fences(translated.join('\n')).join('\u0000') === fences(originals.join('\n')).join('\u0000');
}

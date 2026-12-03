// lib/host-llm.js — 宿主 ctx.llm 的统一调用层（0.7.0 从 lib/translate.js 抽出）。
//
// 本地摘录的「译中文」和「AI 提炼」用的是同一个宿主模型注册表。路由解析、内容块
// 格式、输出预算、超时中止、候选重试、失败原因归一这些与用途无关的部分只写一遍：
// translate.js 与 synthesize.js 各自只负责自己的 prompt 与结果解析。
// 宿主 API 一律鸭子类型（插件不能 import app.asar 里的宿主包），任何形状不符都归成
// 一个 reason 字符串交给调用方，本模块永不抛出。

export const MAX_HOST_ATTEMPTS = 2;

export function msgOf(error) {
  return error && error.message ? String(error.message) : String(error);
}

/** 宿主适配器把 messages[].content 按内容块数组序列化（llm-deepseek/src/serialize.ts 里全是
 *  content.some/flatMap/filter），传字符串会在适配器内抛错、被包成 finish error，
 *  面板只剩一句「模型返回错误」——所以必须发 [{type:'text',text}]。 */
export function buildHostMessages(prompt) {
  return [{ role: 'user', content: [{ type: 'text', text: String(prompt == null ? '' : prompt) }] }];
}

/** 累加流：只认 text-delta，finish 的 reason 原样带出（0.6.1 的形状）。 */
export async function collectStream(iterable, signal) {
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

/** finish reason → 失败说明；stop / 缺失算成功。 */
export function finishError(finish) {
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

/** 挑便宜快的小模型；命中不了取列表第一个。 */
export function pickAutoModel(models) {
  const list = Array.isArray(models) ? models.filter((m) => m && m.provider && m.id) : [];
  if (!list.length) return null;
  const cheap = list.find((m) => /(flash|lite|mini|turbo|nano|small|free|express|haiku)/i.test(m.id + ' ' + (m.name || '')));
  const chosen = cheap || list[0];
  return { provider: chosen.provider, model: chosen.id };
}

/** auto 模式的候选路由：便宜模型优先，其余按宿主列表顺序，最多试两条。 */
export function autoCandidates(models) {
  const list = Array.isArray(models) ? models.filter((m) => m && m.provider && m.id) : [];
  if (!list.length) return [];
  const first = pickAutoModel(list);
  const rest = list.map((m) => ({ provider: m.provider, model: m.id })).filter((c) => c.provider !== first.provider || c.model !== first.model);
  return [first].concat(rest).slice(0, MAX_HOST_ATTEMPTS);
}

/** 输出预算：按输入字符数估，夹在 [min, max]。中文大致一字一 token。 */
export function outputBudget(chars, { min = 1024, max = 8192 } = {}) {
  const n = Number(chars) || 0;
  return Math.min(max, Math.max(min, Math.ceil(n)));
}

/** 宿主配置里的模型列表（llm-models 路由与 auto 候选共用一条枚举路径）。 */
export async function listHostModels(llm, { limit = 300 } = {}) {
  const all = [];
  if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') return all;
  for (const p of (await llm.listProviders()) || []) {
    if (!p || !p.id || all.length >= limit) continue;
    for (const m of (await llm.listModels(p.id)) || []) {
      if (!m || !m.id || all.length >= limit) break;
      all.push({ provider: p.id, id: m.id, name: m.name, defaultMaxTokens: m.defaultMaxTokens });
    }
  }
  return all;
}

/** 一次宿主调用：宿主暴露 prepareCall 时走它（由宿主校验路由并补 adapter 默认值），否则直接 stream。 */
export async function hostAttempt(llm, target, { prompt, budget, purpose, timeoutMs, signal }) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs || 60000));
  const messages = buildHostMessages(prompt);
  try {
    let iterable;
    if (typeof llm.prepareCall === 'function') {
      const prepared = await llm.prepareCall({ provider: target.provider, model: target.model }, controller.signal,
        (controls, model) => {
          const cap = model && Number.isFinite(model.defaultMaxTokens) ? Math.min(model.defaultMaxTokens, budget) : budget;
          return Object.assign({}, controls, { maxTokens: cap });
        });
      iterable = prepared.stream(Object.assign({}, prepared.config, { messages, purpose, signal: controller.signal }));
    } else {
      iterable = llm.stream({ provider: target.provider, model: target.model, purpose, messages, maxTokens: budget, signal: controller.signal });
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

/**
 * 一次「宿主模型生成」：解析候选路由 → 逐条尝试 → 归一失败原因。永不抛出。
 * @param {{getLLM?: () => any, modelHint?: string, listModels?: () => any[],
 *          resolveModel?: Function, prompt: string, budget?: number, purpose?: string,
 *          timeoutMs?: number, signal?: AbortSignal, maxAttempts?: number}} opts
 * @returns {Promise<{text: string, provider: string | null, reason: string | null}>}
 */
export async function runHostCall(opts = {}) {
  const { getLLM, modelHint, listModels, resolveModel, timeoutMs, signal } = opts;
  const purpose = opts.purpose || 'deepwiki-brief';
  const budget = Number.isFinite(opts.budget) ? opts.budget : outputBudget(String(opts.prompt || '').length);
  if (typeof getLLM !== 'function') return { text: '', provider: null, reason: 'llm-unavailable' };
  let llm = null;
  try { llm = getLLM(); } catch { llm = null; }
  if (!llm || (typeof llm.stream !== 'function' && typeof llm.prepareCall !== 'function')) {
    return { text: '', provider: null, reason: 'llm-unavailable' };
  }

  let candidates = [];
  try {
    if (modelHint && modelHint !== 'auto' && modelHint.includes('/')) {
      const slash = modelHint.indexOf('/');
      candidates = [{ provider: modelHint.slice(0, slash), model: modelHint.slice(slash + 1) }];
    } else if (typeof listModels === 'function') {
      candidates = autoCandidates(listModels());
    } else {
      candidates = autoCandidates(await listHostModels(llm));
    }
  } catch (error) {
    return { text: '', provider: null, reason: 'model-list-failed: ' + msgOf(error) };
  }
  if (!candidates.length) return { text: '', provider: null, reason: 'no-host-model' };
  if (typeof resolveModel === 'function') {
    try { resolveModel({ provider: candidates[0].provider, model: candidates[0].model }); }
    catch (error) { return { text: '', provider: null, reason: 'model-unresolved: ' + msgOf(error) }; }
  }

  const attempts = Math.min(candidates.length, opts.maxAttempts || MAX_HOST_ATTEMPTS);
  for (let i = 0; i < attempts; i += 1) {
    const target = candidates[i];
    const label = target.provider + '/' + target.model;
    const last = i === attempts - 1;
    const attempt = await hostAttempt(llm, target, { prompt: opts.prompt, budget, purpose, timeoutMs, signal });
    if (signal && signal.aborted) return { text: '', provider: label, reason: 'stream-aborted' };
    // 一个字都没吐出来才换下一条候选路由：吐过一半再重跑就是双倍延迟
    if (attempt.threw) {
      const reason = 'stream-failed: ' + msgOf(attempt.threw);
      if (!last && !attempt.text) continue;
      return { text: '', provider: label, reason };
    }
    const bad = finishError(attempt.finish);
    if (bad) {
      if (!last && !attempt.text) continue;
      return { text: '', provider: label, reason: bad };
    }
    return { text: attempt.text, provider: label, reason: null };
  }
  return { text: '', provider: null, reason: 'no-host-model' };
}

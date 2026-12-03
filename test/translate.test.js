// test/translate.test.js — lib/translate.js (0.6.0 本地摘录中文翻译).
// Fully offline: the host llm and DeepL are fakes; nothing may throw.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SEG_MARK,
  TRANSLATE_PROVIDERS,
  autoCandidates,
  buildHostMessages,
  translateTokenBudget,
  buildTranslatePrompt,
  codeBlocksPreserved,
  needsTranslation,
  pickAutoModel,
  splitTranslated,
  translateSegments,
} from '../lib/translate.js';

const FENCE = '`'.repeat(3);

test('needsTranslation: only zh needs the model', () => {
  assert.equal(needsTranslation('zh'), true);
  assert.equal(needsTranslation('en'), false);
  assert.equal(needsTranslation(undefined), false);
});

test('buildTranslatePrompt: numbered SEG_MARK anchors + verbatim-code rules', () => {
  const p = buildTranslatePrompt(['alpha', 'beta']);
  assert.equal(p.split(SEG_MARK).length - 1, 4, 'two rule mentions + one anchor per segment');
  assert.ok(p.includes(SEG_MARK + ' 1' + String.fromCharCode(10) + 'alpha'));
  assert.ok(p.includes(SEG_MARK + ' 2' + String.fromCharCode(10) + 'beta'));
  assert.ok(/逐字保留/.test(p), 'must forbid translating code/urls');
  assert.ok(!/```/.test(p.slice(0, 0)), 'noop guard');
});

test('splitTranslated: exact count, intro chatter dropped, tolerant spacing', () => {
  assert.deepEqual(splitTranslated(SEG_MARK + ' 1' + String.fromCharCode(10) + '甲' + String.fromCharCode(10) + String.fromCharCode(10) + SEG_MARK + ' 2' + String.fromCharCode(10) + '乙', 2), ['甲', '乙']);
  assert.deepEqual(splitTranslated('好的，以下是译文：' + String.fromCharCode(10) + SEG_MARK + String.fromCharCode(10) + '甲' + String.fromCharCode(10) + SEG_MARK + ' 2   ' + String.fromCharCode(10) + '乙', 2), ['甲', '乙'], 'leading preamble must be dropped');
  assert.equal(splitTranslated(SEG_MARK + ' 1' + String.fromCharCode(10) + '只有这一段', 2), null, 'too few -> null');
  assert.equal(splitTranslated(SEG_MARK + ' 1' + String.fromCharCode(10) + '甲' + String.fromCharCode(10) + SEG_MARK + ' 2' + String.fromCharCode(10) + '乙' + String.fromCharCode(10) + SEG_MARK + ' 3' + String.fromCharCode(10) + '丙', 2), null, 'too many -> null');
  assert.equal(splitTranslated(SEG_MARK + ' 1' + String.fromCharCode(10) + String.fromCharCode(10) + SEG_MARK + ' 2' + String.fromCharCode(10) + '乙', 2), null, 'empty segment -> null');
  assert.equal(splitTranslated('', 1), null);
});

test('pickAutoModel: cheap model first, else list order, junk ignored', () => {
  assert.deepEqual(pickAutoModel([{ provider: 'a', id: 'big-model' }, { provider: 'b', id: 'tiny-flash' }]), { provider: 'b', model: 'tiny-flash' });
  assert.deepEqual(pickAutoModel([{ provider: 'a', id: 'big-model' }]), { provider: 'a', model: 'big-model' });
  assert.deepEqual(pickAutoModel([{ provider: 'a', id: 'x', name: 'Turbo edition' }]), { provider: 'a', model: 'x' }, 'name counts for the cheap hint');
  assert.equal(pickAutoModel([]), null);
  assert.equal(pickAutoModel(null), null);
  assert.equal(pickAutoModel([{ id: 'no-provider' }, null]), null);
});

/** 宿主把 messages[].content 当内容块数组序列化（llm-deepseek/src/serialize.ts 用
 *  content.some/flatMap/filter），字符串会在适配器里抛 TypeError 并被包成 finish error。
 *  假 llm 必须一样严格，否则 0.6.0 那个 bug 在测试里是绿的。 */
function hostContentText(req) {
  const c = req && req.messages && req.messages[0] && req.messages[0].content;
  if (!Array.isArray(c) || !c.every((b) => b && b.type === 'text' && typeof b.text === 'string')) return null;
  return c.map((b) => b.text).join('');
}

function strictFinish() {
  return { type: 'finish', reason: { kind: 'error', failure: { code: 'UNKNOWN', message: 'message.content.flatMap is not a function' } } };
}

function fakeLLM(chunks, seen) {
  return {
    listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }],
    listModels: async (p) => (p === 'deepseek' ? [{ id: 'deepseek-chat', name: 'Chat' }, { id: 'deepseek-flash', name: 'Flash' }] : []),
    stream(req) {
      seen.push(req);
      if (hostContentText(req) === null) return (async function* () { yield strictFinish(); })();
      return (async function* () { for (const c of chunks) yield c; })();
    },
  };
}

function streamOf(segments) {
  const NL = String.fromCharCode(10);
  const chunks = [];
  segments.forEach((s, i) => {
    chunks.push({ type: 'block-start', index: 0, blockType: 'text' });
    // 真实模型在段之间会换行：标记必须落在行首
    chunks.push({ type: 'text-delta', index: 0, text: SEG_MARK + ' ' + (i + 1) + NL + s + NL + NL });
    chunks.push({ type: 'block-end', index: 0, block: {} });
  });
  chunks.push({ type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } });
  chunks.push({ type: 'finish', reason: 'stop' });
  return chunks;
}

test('hosted path: auto model picked, text-deltas joined, provider labelled', async () => {
  const seen = [];
  const r = await translateSegments({
    segments: ['甲原文', '乙原文'],
    provider: 'hosted',
    model: 'auto',
    getLLM: () => fakeLLM(streamOf(['甲译文', '乙译文']), seen),
  });
  assert.equal(r.reason, null);
  assert.deepEqual(r.translated, ['甲译文', '乙译文']);
  assert.equal(r.provider, 'deepseek/deepseek-flash', 'auto must prefer the cheap model');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].provider, 'deepseek');
  assert.equal(seen[0].model, 'deepseek-flash');
  assert.equal(seen[0].messages.length, 1);
  assert.ok(hostContentText(seen[0]).includes(SEG_MARK), 'prompt carries the segment anchors');
  assert.ok(seen[0].maxTokens >= 1024, 'budget must leave room for the whole brief');
  assert.ok(seen[0].maxTokens <= 8192);
  assert.ok(seen[0].signal instanceof AbortSignal, 'abort signal passed to the host');
});

test('hosted path: explicit provider/model hint skips enumeration', async () => {
  const seen = [];
  const llm = fakeLLM(streamOf(['甲', '乙']), seen);
  llm.listProviders = () => { throw new Error('must not enumerate when the model is pinned'); };
  const r = await translateSegments({ segments: ['a', 'b'], provider: 'hosted', model: 'pi/gpt-4o-mini', getLLM: () => llm });
  assert.equal(r.provider, 'pi/gpt-4o-mini');
  assert.equal(seen[0].model, 'gpt-4o-mini');
});

test('hosted path: no ctx.llm / no stream -> llm-unavailable, never throws', async () => {
  for (const getLLM of [undefined, () => undefined, () => ({})]) {
    const r = await translateSegments({ segments: ['a'], provider: 'hosted', getLLM });
    assert.equal(r.translated, null);
    assert.equal(r.reason, 'llm-unavailable');
  }
});

test('hosted path: error/abort finish reasons surface as a reason', async () => {
  const r1 = await translateSegments({
    segments: ['a'], provider: 'hosted',
    getLLM: () => fakeLLM([{ type: 'text-delta', index: 0, text: SEG_MARK + ' 1' + String.fromCharCode(10) + '甲' }, { type: 'finish', reason: { kind: 'error', failure: { message: 'rate limited', code: 'RATE_LIMIT' } } }], []),
  });
  assert.equal(r1.translated, null);
  assert.equal(r1.reason, 'stream-error RATE_LIMIT: rate limited', 'the host failure code must survive into the reason');

  const r2 = await translateSegments({
    segments: ['a'], provider: 'hosted',
    getLLM: () => fakeLLM([{ type: 'finish', reason: { kind: 'aborted', failure: { message: 'timeout' } } }], []),
  });
  assert.equal(r2.reason, 'stream-aborted timeout');

  const r3 = await translateSegments({
    segments: ['a'], provider: 'hosted',
    getLLM: () => ({ listProviders: () => [], listModels: async () => [], stream: () => [] }),
  });
  assert.equal(r3.reason, 'no-host-model');
});

test('hosted path: stream throws mid-flight -> stream-failed', async () => {
  const llm = {
    listProviders: () => [{ id: 'p' }],
    listModels: async () => [{ id: 'm' }],
    stream() { return (async function* () { yield { type: 'text-delta', index: 0, text: 'x' }; throw new Error('socket reset'); })(); },
  };
  const r = await translateSegments({ segments: ['a'], provider: 'hosted', getLLM: () => llm });
  assert.equal(r.translated, null);
  assert.match(r.reason, /^stream-failed: socket reset$/);
});

test('hosted path: resolveModel failure reported, not thrown', async () => {
  const r = await translateSegments({
    segments: ['a'], provider: 'hosted', model: 'p/m',
    getLLM: () => fakeLLM(streamOf(['甲']), []),
    resolveModel: () => { throw new Error('unknown model'); },
  });
  assert.equal(r.reason, 'model-unresolved: unknown model');
});

test('hosted path: the shipped request shape satisfies the host serializer', async () => {
  assert.deepEqual(buildHostMessages('hi'), [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]);
  const seen = [];
  const r = await translateSegments({ segments: ['甲原文'], provider: 'hosted', getLLM: () => fakeLLM(streamOf(['甲译文']), seen) });
  assert.equal(r.reason, null, 'a string content would have come back as finish{kind:error}');
  assert.equal(hostContentText(seen[0]).includes(SEG_MARK), true);
});

test('hosted path: token budget scales with the text, clamped to 1024–8192', () => {
  assert.equal(translateTokenBudget(['x']), 1024, 'floor');
  assert.equal(translateTokenBudget(['a'.repeat(2000)]), 2000);
  assert.equal(translateTokenBudget(['y'.repeat(5000), 'z'.repeat(4000)]), 8192, 'ceiling');
  assert.equal(translateTokenBudget(null), 1024);
});

test('hosted path: autoCandidates keeps the cheap pick first and caps the retry', () => {
  assert.deepEqual(
    autoCandidates([{ provider: 'a', id: 'big' }, { provider: 'b', id: 'tiny-flash' }]),
    [{ provider: 'b', model: 'tiny-flash' }, { provider: 'a', model: 'big' }],
  );
  assert.equal(autoCandidates([{ provider: 'a', id: 'm1' }, { provider: 'b', id: 'm2' }, { provider: 'c', id: 'm3' }]).length, 2);
  assert.deepEqual(autoCandidates([]), []);
  assert.deepEqual(autoCandidates(null), []);
});

test('hosted path: a route that produced nothing falls back to the next candidate', async () => {
  const seen = [];
  const llm = {
    listProviders: () => [{ id: 'p' }],
    listModels: async () => [{ id: 'plain' }, { id: 'tiny-flash' }],
    stream(req) {
      seen.push(req.model);
      if (req.model === 'tiny-flash') return (async function* () { yield strictFinish(); })();
      return (async function* () { for (const c of streamOf(['甲', '乙'])) yield c; })();
    },
  };
  const r = await translateSegments({ segments: ['a', 'b'], provider: 'hosted', getLLM: () => llm });
  assert.equal(r.reason, null, 'the second route must save the translation');
  assert.equal(r.provider, 'p/plain');
  assert.deepEqual(seen, ['tiny-flash', 'plain'], 'cheap model first, then list order');
});

test('hosted path: prepareCall is preferred and its config carried into stream', async () => {
  const seen = [];
  const llm = fakeLLM(streamOf(['甲', '乙']), seen);
  llm.prepareCall = async (target, signal, configure) => {
    assert.equal(target.provider, 'pi');
    assert.equal(target.model, 'gpt-4o-mini');
    assert.ok(signal instanceof AbortSignal);
    const controls = configure({ temperature: 0.2, maxTokens: 256 }, { id: target.model, defaultMaxTokens: 512 });
    assert.equal(controls.maxTokens, 512, 'the model default clamps the budget');
    return { config: { provider: target.provider, model: target.model, ...controls }, stream: (req) => { seen.push(req); return (async function* () { for (const c of streamOf(['甲', '乙'])) yield c; })(); } };
  };
  const r = await translateSegments({ segments: ['a', 'b'], provider: 'hosted', model: 'pi/gpt-4o-mini', getLLM: () => llm });
  assert.equal(r.reason, null);
  assert.deepEqual(r.translated, ['甲', '乙']);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].temperature, 0.2, 'prepared config is carried through');
  assert.equal(seen[0].maxTokens, 512);
  assert.ok(Array.isArray(seen[0].messages[0].content));
});

test('deepl-free: key comes from readEnv only; request shape; failures', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ translations: [{ text: '甲' }, { text: '乙' }] }) };
  };
  const r = await translateSegments({ segments: ['alpha', 'beta'], provider: 'deepl-free', readEnv: (k) => (k === 'DEEPL_API_KEY' ? ' secret ' : undefined), fetchImpl });
  assert.deepEqual(r.translated, ['甲', '乙']);
  assert.equal(r.provider, 'deepl-free');
  assert.match(seen[0].url, /^https:\/\/api-free\.deepl\.com\/v2\/translations$/);
  assert.equal(seen[0].init.headers.Authorization, 'DeepL-Auth-Key secret', 'trimmed key, legacy header');
  const body = JSON.parse(seen[0].init.body);
  assert.deepEqual(body.text, ['alpha', 'beta']);
  assert.equal(body.target_lang, 'ZH');
  assert.equal(body.preserve_formatting, true);

  const noKey = await translateSegments({ segments: ['a'], provider: 'deepl-free', readEnv: () => undefined, fetchImpl });
  assert.equal(noKey.reason, 'no-deepl-key');
  const noFetch = await translateSegments({ segments: ['a'], provider: 'deepl-free', readEnv: () => 'k' });
  assert.equal(noFetch.reason, 'fetch-unavailable');
  const http = await translateSegments({ segments: ['a'], provider: 'deepl-free', readEnv: () => 'k', fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
  assert.equal(http.reason, 'deepl-http-429');
  const short = await translateSegments({ segments: ['a', 'b'], provider: 'deepl-free', readEnv: () => 'k', fetchImpl: async () => ({ ok: true, json: async () => ({ translations: [{ text: '甲' }] }) }) });
  assert.equal(short.reason, 'segment-count-mismatch');
  const blank = await translateSegments({ segments: ['a'], provider: 'deepl-free', readEnv: () => 'k', fetchImpl: async () => ({ ok: true, json: async () => ({ translations: [{ text: '   ' }] }) }) });
  assert.equal(blank.reason, 'empty-segment');
  const boom = await translateSegments({ segments: ['a'], provider: 'deepl-free', readEnv: () => 'k', fetchImpl: async () => { throw new Error('enotfound'); } });
  assert.equal(boom.reason, 'deepl-failed: enotfound');
});

test('translateSegments: input hygiene and provider normalization', async () => {
  assert.equal((await translateSegments({ segments: [], provider: 'hosted' })).reason, 'nothing-to-translate');
  assert.equal((await translateSegments({ provider: 'hosted' })).reason, 'nothing-to-translate');
  assert.equal((await translateSegments({ segments: ['a', '  '], provider: 'hosted' })).reason, 'empty-segment');
  assert.equal((await translateSegments({ segments: ['a'], provider: 'weird' , getLLM: () => undefined})).reason, 'provider-auto');
  assert.equal((await translateSegments({ segments: ['a'], getLLM: () => undefined })).reason, 'provider-auto', 'default provider never calls a model');
  assert.deepEqual(TRANSLATE_PROVIDERS, ['auto', 'hosted', 'deepl-free']);
});

test('codeBlocksPreserved: fence drift rejects the whole translation', () => {
  const originals = ['intro ' + FENCE + 'js' + String.fromCharCode(10) + 'const a = 1' + String.fromCharCode(10) + FENCE + ' tail'];
  assert.equal(codeBlocksPreserved(['序 ' + FENCE + 'js' + String.fromCharCode(10) + 'const a = 1' + String.fromCharCode(10) + FENCE + ' 尾'], originals), true);
  assert.equal(codeBlocksPreserved(['序 ' + FENCE + 'js' + String.fromCharCode(10) + 'const a = 中文' + String.fromCharCode(10) + FENCE], originals), false, 'translated code must be rejected');
  assert.equal(codeBlocksPreserved([FENCE + 'js' + String.fromCharCode(10) + FENCE], originals), false, 'dropped fence body');
  assert.equal(codeBlocksPreserved(['a', 'b'], originals), false, 'segment count drift');
  assert.equal(codeBlocksPreserved(null, originals), true, 'no translation -> caller falls back anyway');
});

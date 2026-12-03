import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 二期接线测试：webServer 路由注册、connection 拒绝、configEditor 写回、敌意 ctx 兼容。
// 全部用假 ctx 驱动，不碰网络。

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.join(HERE, '..', 'index.js')

function makeRes() {
  const res = { statusCode: 0, chunks: [] }
  res.writeHead = (status) => { res.statusCode = status }
  res.end = (chunk) => { if (chunk) res.chunks.push(chunk) }
  res.json = () => JSON.parse(res.chunks.join(''))
  return res
}

function makeReq(method, url, body) {
  const req = { method, url }
  if (body !== undefined) {
    req[Symbol.asyncIterator] = async function* () {
      yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
    }
  }
  return req
}

class Harness {
  constructor(dir, opts = {}) {
    this.dir = dir
    this.opts = opts
    this.registrations = []
    this.routes = []
    this.edits = []
    this.entry = { id: 'deepwiki', enabled: true }
  }

  makeCtx() {
    const self = this
    const base = {
      // 0.6.0：插件经 ctx.get('llm') 惰性取宿主模型服务，测试里给个假的流式 stub
      tools: { register: (name, def) => self.registrations.push({ name, def }) },
      logger: { info: () => {}, warn: () => {}, error: () => {} },
      webServer: {
        register: (spec) => { self.routes.push(spec); return () => { self.routes = [] } },
      },
      effect: (fn) => fn(),
      get: (name) => {
        if (name === 'configEditor' && self.opts.editor !== false) {
          return {
            edit: async (entry, mutator) => {
              self.edits.push({ entry, next: mutator(self.opts.currentRow || {}) })
            },
          }
        }
        if (name === 'connection' && self.opts.connection) return self.opts.connection
        if (name === 'llm' && self.opts.llm) return self.opts.llm
        return undefined
      },
      fiber: { entry: this.entry },
    }
    return new Proxy(base, {
      get(target, prop) {
        if (prop in target) return target[prop]
        if (typeof prop === 'symbol') return undefined
        throw new Error('unexpected ctx read: ' + String(prop))
      },
    })
  }

  async apply(config) {
    const mod = await import('../index.js')
    mod.apply(this.makeCtx(), config)
    return mod
  }

  handler() {
    assert.equal(this.routes.length, 1, 'one prefix route registered')
    assert.equal(this.routes[0].kind, 'prefix')
    assert.equal(this.routes[0].path, '/deepwiki/api')
    return this.routes[0].handler
  }
}

test('二期接线：inject 增加 webServer', async () => {
  const mod = await import('../index.js')
  assert.deepEqual([...mod.inject].sort(), ['tools', 'webServer'])
})

test('注册 /deepwiki/api 路由；GET repos 返回空目录列表', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const t = new Harness(dir)
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills') })
  assert.equal(t.registrations.length, 4, '四个工具照常注册')
  const res = makeRes()
  await t.handler()(makeReq('GET', '/deepwiki/api/repos'), res)
  assert.equal(res.statusCode, 200)
  const payload = res.json()
  assert.equal(payload.ok, true)
  assert.deepEqual(payload.result.repos, [])
  await fs.rm(dir, { recursive: true, force: true })
})

test('connection.requestRejection 先拒后放：403 不进路由', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const t = new Harness(dir, {
    connection: {
      requestRejection: (req) => (req.url.includes('secret') ? 403 : undefined),
    },
  })
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills') })
  const bad = makeRes()
  await t.handler()(makeReq('GET', '/deepwiki/api/secret'), bad)
  assert.equal(bad.statusCode, 403)
  assert.equal(bad.json().error.code, 'forbidden')
  const ok = makeRes()
  await t.handler()(makeReq('GET', '/deepwiki/api/repos'), ok)
  assert.equal(ok.statusCode, 200)
  await fs.rm(dir, { recursive: true, force: true })
})

test('POST config 经 configEditor 写回本行配置（合并到当前行）', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const t = new Harness(dir, { currentRow: { enabled: true, ttlDays: 3 } })
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills') })
  const res = makeRes()
  await t.handler()(makeReq('POST', '/deepwiki/api/config', { ttlDays: 21 }), res)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().result, { saved: { ttlDays: 21 }, restart: true })
  assert.equal(t.edits.length, 1)
  assert.equal(t.edits[0].entry, t.entry)
  assert.deepEqual(t.edits[0].next, { enabled: true, ttlDays: 21 })
  await fs.rm(dir, { recursive: true, force: true })
})

test('configEditor 缺席 → CONFIG_UNAVAILABLE 400', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const t = new Harness(dir, { editor: false })
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills') })
  const res = makeRes()
  await t.handler()(makeReq('POST', '/deepwiki/api/config', { ttlDays: 14 }), res)
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().error.code, 'CONFIG_UNAVAILABLE')
  await fs.rm(dir, { recursive: true, force: true })
})

test('GET config 反映当前生效配置（parseNum 之后的值）', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const t = new Harness(dir)
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills'), ttlDays: 999 })
  const res = makeRes()
  await t.handler()(makeReq('GET', '/deepwiki/api/config'), res)
  const cfg = res.json().result
  assert.equal(cfg.current.ttlDays, 90, 'ttlDays 被钳到上限 90')
  assert.equal(cfg.current.pageMaxChars, 18000)
  assert.equal(cfg.dataDir, dir)
  await fs.rm(dir, { recursive: true, force: true })
})


// ==== 0.7.0 接线：ctx.llm 提炼链路（真 index.js + 真 lib/*，只有模型是假的） ====
const SEVEN = (n) => '## ' + n + '. 小节' + n + String.fromCharCode(10) + '这是第 ' + n + ' 段的中文提炼内容。'

const WIKI_PAGES = {
  'pages/01-overview.md': [
    '# Overview',
    '',
    'Ky is a tiny HTTP client built on top of fetch, with retries and hooks.',
    'It has zero dependencies and works in every modern browser, Node.js and Deno.',
    '',
    '## Install',
    '',
    'Install it with your package manager of choice and import the default export.',
  ].join(String.fromCharCode(10)),
  'pages/02-architecture.md': [
    '# Architecture',
    '',
    'Ky wraps the global fetch function and layers a request pipeline on top of it.',
    'Each request passes through before-request hooks, then the core caller, then response parsing.',
    'The design keeps the core tiny while letting callers compose behaviour through the hook chain.',
  ].join(String.fromCharCode(10)),
}

async function seedCache(dir) {
  const repoDir = path.join(dir, 'acme__widgets')
  await fs.mkdir(path.join(repoDir, 'pages'), { recursive: true })
  const pages = Object.entries(WIKI_PAGES).map(([file, text], i) => ({ n: i + 1, title: file.split('-').slice(1)[0].replace('.md', ''), file, chars: text.length }))
  await fs.writeFile(path.join(repoDir, 'index.json'), JSON.stringify({
    repo: 'acme/widgets',
    fetchedAt: '2026-01-18T00:00:00.000Z',
    structure: '## Overview\n## Architecture',
    totalChars: Object.values(WIKI_PAGES).join('').length,
    pages,
  }), 'utf8')
  for (const [file, text] of Object.entries(WIKI_PAGES)) await fs.writeFile(path.join(repoDir, file), text, 'utf8')
  return repoDir
}

// 像宿主一样严格：content 必须是 [{type:'text',text}]，字符串换 finish{kind:'error',code:'UNKNOWN'}
// （packages/llm/llm-deepseek/src/serialize.ts），并走 prepareCall 正规入口。
function llmStub(state) {
  state.prepareCalls = state.prepareCalls || []
  const reply = (req) => {
    state.requests.push(req)
    const c = req.messages[0].content
    if (!Array.isArray(c) || !c.every((b) => b && b.type === 'text' && typeof b.text === 'string')) {
      return (async function* () { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'UNKNOWN', message: 'message.content.flatMap is not a function' } } }; })()
    }
    const marks = c.map((b) => b.text).join('').match(/^:::DWSEG::: \d+$/gm) || []
    return (async function* () {
      yield { type: 'text-delta', index: 0, text: '这是译文：' }
      for (let i = 0; i < marks.length; i += 1) {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: String.fromCharCode(10) + marks[i] + String.fromCharCode(10) + '中文段落' + (i + 1) + '。' + String.fromCharCode(10) }
        yield { type: 'block-end', index: 0, block: {} }
      }
      yield { type: 'finish', reason: 'stop' }
    })()
  }
  return {
    listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }],
    listModels: async (p) => (p === 'deepseek' ? [{ id: 'deepseek-chat', name: 'Chat' }, { id: 'deepseek-flash', name: 'Flash' }] : []),
    stream: reply,
    prepareCall: async (target, signal, configure) => {
      state.prepareCalls.push({ target, signal })
      const controls = configure({ temperature: 0.3, maxTokens: 128 }, { id: target.model, defaultMaxTokens: 8192 })
      return { config: { provider: target.provider, model: target.model, ...controls }, stream: reply }
    },
  }
}

// 提炼管线的假模型：规划调用回 JSON 计划，成文调用回七段 markdown（真 index.js + 真 lib/*）。
function synthStub(state) {
  const reply = (req) => {
    state.requests.push(req)
    const c = req.messages[0].content
    if (!Array.isArray(c) || !c.every((b) => b && b.type === 'text' && typeof b.text === 'string')) {
      return (async function* () { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'UNKNOWN', message: 'content must be blocks' } } }; })()
    }
    const text = c.map((b) => b.text).join('')
    const isPlan = /"sections"\s*:\s*\[\s*\{\s*"n"/.test(text)
    const out = isPlan
      ? JSON.stringify({ sections: [1, 2, 3, 4, 5, 6].map((n) => ({ n, pages: [1, 2], terms: n === 3 ? ['install'] : [] })) })
      : ['一句话：Ky 是构建在 fetch 之上的极简 HTTP 客户端。', '', '## 1. 一句话定位', '内容一。', '', '## 2. 核心理念', '内容二。', '', '## 3. 快速上手', '内容三。', '', '## 4. 核心概念', '内容四。', '', '## 5. 架构一览', '内容五。', '', '## 6. 边界与坑', '内容六。', '', '## 7. 阅读路径', '先看 Overview。'].join(String.fromCharCode(10))
    return (async function* () {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: out }
      yield { type: 'block-end', index: 0, block: {} }
      yield { type: 'finish', reason: 'stop' }
    })()
  }
  return {
    listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }],
    listModels: async (p) => (p === 'deepseek' ? [{ id: 'deepseek-chat', name: 'Chat' }, { id: 'deepseek-flash', name: 'Flash' }] : []),
    stream: reply,
    prepareCall: async (target, signal, configure) => {
      state.prepareCalls.push({ target, signal })
      const controls = configure({ temperature: 0.3, maxTokens: 128 }, { id: target.model, defaultMaxTokens: 8192 })
      return { config: { provider: target.provider, model: target.model, ...controls }, stream: reply }
    },
  }
}

test('0.7 接线：本地摘录经宿主模型提炼成中文七段并缓存', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-ai-'))
  const repoDir = await seedCache(dir)
  const state = { requests: [], prepareCalls: [] }
  const t = new Harness(dir, { llm: synthStub(state) })
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills'), aiProvider: 'ai', aiModel: 'auto', aiTimeoutMs: 30000 })
  const handler = t.handler()

  const cfgRes = makeRes()
  await handler(makeReq('GET', '/deepwiki/api/config'), cfgRes)
  assert.equal(cfgRes.json().result.current.aiProvider, 'ai', 'plugin config carries the processing mode')

  const probe = makeRes()
  await handler(makeReq('GET', '/deepwiki/api/llm-models'), probe)
  const p = probe.json().result
  assert.equal(p.llmReady, true)
  assert.deepEqual(p.ai, { provider: 'ai', model: 'auto', timeoutMs: 30000 })
  assert.deepEqual(p.aiProviders, ['ai', 'deepl', 'off'])

  const first = makeRes()
  await handler(makeReq('POST', '/deepwiki/api/brief', { repo: 'acme/widgets', source: 'local' }), first)
  const r1 = first.json().result
  assert.equal(first.statusCode, 200)
  assert.equal(r1.source, 'local-ai', 'the distilled card, not the raw excerpt')
  assert.equal(r1.provider, 'deepseek/deepseek-flash', 'auto prefers the cheap model')
  assert.equal(r1.note, null, 'all seven sections came out of the model: ' + JSON.stringify(r1.note))
  assert.equal(r1.brief.conclusion, 'Ky 是构建在 fetch 之上的极简 HTTP 客户端。')
  assert.equal(r1.brief.sections.length, 7)
  assert.equal(r1.brief.sections.every((s) => s.body && !s.fromExcerpt), true, 'no section needed the excerpt fallback')
  assert.ok(Array.isArray(r1.sources) && r1.sources.length >= 1, 'the card cites the pages it used')
  assert.equal(state.requests.length, 2, 'plan + write, exactly two model calls')
  assert.deepEqual(state.requests.map((r) => r.purpose), ['deepwiki-brief-plan', 'deepwiki-brief-write'], 'every host call is tagged for the panel log')
  assert.equal(state.requests[0].maxTokens <= 2048, true, 'the plan call keeps a small budget')
  assert.equal(state.requests[1].maxTokens > 128, true, 'the write call gets a real output budget')
  assert.equal(state.prepareCalls.length, 2, 'prepareCall is the only entry point')
  assert.ok(state.requests[1].signal instanceof AbortSignal)
  assert.equal(Array.isArray(state.requests[1].messages[0].content), true, 'content blocks, never a bare string')
  const cached = JSON.parse(await fs.readFile(path.join(repoDir, 'brief.local-ai.json'), 'utf8'))
  assert.equal(cached.fetchedAt, '2026-01-18T00:00:00.000Z')
  assert.equal(cached.lang, 'zh')
  assert.equal(cached.provider, 'deepseek/deepseek-flash')

  const second = makeRes()
  await handler(makeReq('POST', '/deepwiki/api/brief', { repo: 'acme/widgets', source: 'local' }), second)
  const r2 = second.json().result
  assert.equal(r2.source, 'local-ai-cache')
  assert.equal(r2.brief.conclusion, r1.brief.conclusion, 'cache serves the same card')
  assert.deepEqual(r2.sources, r1.sources, 'the citations survive the cache')
  assert.equal(state.requests.length, 2, 'the cache never wakes the model')

  const forced = makeRes()
  await handler(makeReq('POST', '/deepwiki/api/brief', { repo: 'acme/widgets', source: 'local', force: true }), forced)
  assert.equal(forced.json().result.source, 'local-ai')
  assert.equal(state.requests.length, 4, 'force re-runs the whole pipeline')
  await fs.rm(dir, { recursive: true, force: true })
})

test('宿主没有 llm 服务时本地摘录退回英文原文并说明原因', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-tr-none-'))
  await seedCache(dir)
  const t = new Harness(dir) // ctx.get('llm') -> undefined
  await t.apply({ dataDir: dir, skillsDir: path.join(dir, 'skills'), translateProvider: 'hosted' })
  const res = makeRes()
  await t.handler()(makeReq('POST', '/deepwiki/api/brief', { repo: 'acme/widgets', source: 'local' }), res)
  const r = res.json().result
  assert.equal(res.statusCode, 200)
  assert.equal(r.source, 'local')
  assert.equal(r.note, '宿主未提供模型服务（ctx.llm 不可用），已回退本地摘录')
  assert.ok(r.brief.conclusion.startsWith('Ky is a tiny HTTP client'), 'English excerpt intact')
  await fs.rm(dir, { recursive: true, force: true })
})

test('敌意 ctx（无 webServer/effect/get 抛错）→ 工具照常注册，不炸', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dw-wire-'))
  const registrations = []
  const hostile = new Proxy({ tools: { register: (name, def) => registrations.push({ name, def }) } }, {
    get(target, prop) {
      if (prop in target) return target[prop]
      if (typeof prop === 'symbol') return undefined
      throw new Error('hostile: ' + String(prop))
    },
  })
  const mod = await import('../index.js')
  mod.apply(hostile, { dataDir: dir, skillsDir: path.join(dir, 'skills') })
  assert.equal(registrations.length, 4)
  await fs.rm(dir, { recursive: true, force: true })
})

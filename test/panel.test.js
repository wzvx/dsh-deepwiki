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

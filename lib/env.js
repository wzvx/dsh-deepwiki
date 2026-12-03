// lib/env.js — 只读的环境取值器（0.6.0，给 DeepL 密钥用）。
//
// 顺序：进程环境 → $DSH_HOME/.env → ~/.dsh/.env。文件只在第一次取值时读一次。
// 密钥绝不写进 profile 配置：lib/config-editor.js 改的是插件自身条目，宿主会因此
// 重启本插件，而且把 secret 落进可同步的配置文件不是我们要做的事（One Pack 会把
// settings 分区推上 GitHub）。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function parseDotEnv(text) {
  const out = {}
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '')
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    let value = line.slice(eq + 1).trim()
    const quote = value[0]
    if (quote === '"' || quote === "'") {
      // 引号内允许 # 与空格：取到配对的引号为止，后面的东西当注释丢掉
      const end = value.indexOf(quote, 1)
      value = end > 0 ? value.slice(1, end) : value.slice(1)
    } else {
      value = value.replace(/\s+#.*$/, '').trim() // 行尾注释
    }
    if (value) out[key] = value
  }
  return out
}

/**
 * @param {{env?: Record<string, string|undefined>, home?: string, readFile?: (p: string) => string,
 *          candidateDirs?: string[]}} opts 测试里全部可注入，默认走真实 fs。
 * @returns {(name: string) => string | undefined}
 */
export function makeEnvReader(opts = {}) {
  const env = opts.env ?? process.env ?? {}
  const readFile = opts.readFile ?? ((p) => fs.readFileSync(p, 'utf8'))
  const home = opts.home ?? (() => { try { return os.homedir() } catch { return '' } })()
  const dirs = opts.candidateDirs ?? [
    String(env.DSH_HOME ?? '').trim() ? path.resolve(String(env.DSH_HOME).trim()) : '',
    home ? path.join(home, '.dsh') : '',
  ].filter(Boolean)
  let loaded = null
  const load = () => {
    if (loaded) return loaded
    loaded = {}
    for (const dir of dirs) {
      let text
      try {
        text = readFile(path.join(dir, '.env'))
      } catch {
        continue
      }
      const parsed = parseDotEnv(text)
      // 先出现的目录优先，后面的只补缺
      for (const [k, v] of Object.entries(parsed)) if (!(k in loaded)) loaded[k] = v
    }
    return loaded
  }
  return (name) => {
    if (!name) return undefined
    const fromProcess = env[name]
    if (typeof fromProcess === 'string' && fromProcess.trim()) return fromProcess
    const fromFile = load()[name]
    return typeof fromFile === 'string' && fromFile.trim() ? fromFile : undefined
  }
}

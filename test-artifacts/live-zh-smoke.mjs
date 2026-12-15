// one-off live check: does upstream really answer buildZhPrompt in 7-section zh md?
import { askQuestion } from '../lib/mcp.js'
import { buildZhPrompt, parseZhBrief } from '../lib/brief.js'
import { loadIndex } from '../lib/cache.js'
const root = 'C:/Users/Administrator/.dsh/plugin-data/deepwiki'
const repo = 'sindresorhus/ky'
const idx = await loadIndex(root, repo)
console.log('index ok:', !!idx, 'fetchedAt:', idx && idx.fetchedAt)
const md = await askQuestion(repo, buildZhPrompt(repo), { timeoutMs: 120000 })
console.log('RAW HEAD >>>', md.slice(0, 400).replace(/\n/g, ' | '))
const parsed = parseZhBrief(md, idx, { now: Date.now })
console.log('PARSED:', parsed ? {
  conclusion: (parsed.conclusion || '').slice(0, 80),
  secs: parsed.sections.map((s) => s.n + ':' + (s.body ? s.body.length : 'null')).join(', '),
} : 'NULL')

import { buildBrief } from '../lib/brief.js'
import fs from 'node:fs/promises'
const root = 'C:/Users/Administrator/.dsh/plugin-data/deepwiki'
const idx = JSON.parse(await fs.readFile(root + '/Tencent__LoopForge/index.json', 'utf8'))
const b = await buildBrief(idx, root, {})
console.log('CONCL:', b.conclusion)
for (const s of b.sections) {
  console.log('=== ' + s.n + ' ' + s.title + ' | pages: ' + (s.pages.join(',') || '(none)'))
  console.log((s.body || '(null)').slice(0, 420))
}
const all = b.conclusion + JSON.stringify(b.sections)
for (const bad of ['<details>', '<summary>', 'Relevant source files', ']()', '**']) {
  console.log('contains ' + JSON.stringify(bad) + ':', all.includes(bad))
}

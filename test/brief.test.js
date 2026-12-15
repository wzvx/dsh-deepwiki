// test/brief.test.js — lib/brief.js: deterministic 7-section 速览 assembled from
// cached wiki pages. Hand-built cache dirs; disk-only, never touches the network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { buildBrief, proseParagraphs, SECTION_TITLES, SECTION_TITLES_EN, parseZhBrief, briefBudget, buildZhPrompt, readZhBrief, writeZhBrief, stripUpstreamFooter, BRIEF_ZH_FILE, BRIEF_ZH_PROMPT_VERSION } from '../lib/brief.js'

async function tempRoot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-brief-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return root
}

// pages: [{ n, title, text }] — mirrors lib/cache.js layout exactly.
async function writeCache(t, repo, pages) {
  const root = await tempRoot(t)
  const dirName = repo.replace('/', '__')
  await fs.mkdir(path.join(root, dirName, 'pages'), { recursive: true })
  const index = { repo, fetchedAt: '2026-01-18T00:00:00.000Z', pageCount: pages.length, totalChars: 0, splitFailed: false, pages: [] }
  for (const p of pages) {
    const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page'
    const file = 'pages/' + String(p.n).padStart(2, '0') + '-' + slug + '.md'
    await fs.writeFile(path.join(root, dirName, file), p.text, 'utf8')
    index.pages.push({ n: p.n, title: p.title, file, chars: p.text.length })
    index.totalChars += p.text.length
  }
  await fs.writeFile(path.join(root, dirName, 'index.json'), JSON.stringify(index), 'utf8')
  return { root, index }
}

const OVERVIEW = ['# Page: Overview', '', '# Overview', '',
  'Ky is a minimal HTTP client built on the modern fetch API. It was created because the official fetch API does not support request cancellation, an optimized retry mechanism, or request timeouts.', '',
  'The Ky request instance is an extended version of the official Request with added sugar. Using Ky, you can rewrite your axios or fetch based requests with a modern, fluent interface.', '',
  'Ky works in browsers, Node.js, Deno and every runtime that implements fetch.', '',
  'Relevant files:', '- source/index.ts', ''].join('\n')
const QUICKSTART = ['# Page: Quick Start', '', '# Quick Start', '',
  'Install Ky with your package manager and import the default instance. The API surface is a small wrapper around fetch with sane defaults for retries, timeouts and hooks.', '',
  '```js', "import ky from 'ky'", '', "const data = await ky.post('https://example.com', { json: { hello: true } }).json()", 'console.log(data)', '```', ''].join('\n')
const PHILOSOPHY = ['# Page: Comparison and Design Philosophy', '', '# Comparison and Design Philosophy', '',
  'The design philosophy favors a small core over an all-in-one client: everything builds on the standard fetch primitives instead of a custom transport layer.', '',
  'Compared with axios the API surface is intentionally tiny, and compared with undici the focus is browser-first ergonomics rather than raw performance.', ''].join('\n')
const ARCH = ['# Page: Architecture', '', '# Architecture', '',
  'Internally every request flows through a lifecycle pipeline: options merging, hook execution, the fetch call itself, then response handling with retries scheduled by the delay function.', '',
  'The core module never talks to the network directly; it composes small utilities for merging, timeouts and cancellation.', ''].join('\n')
const OPTIONS = ['# Page: Request Options', '', '# Request Options', '',
  'Request options extend the standard fetch RequestInit with retry, hooks, timeout, prefixUrl, searchParams and a custom fetch implementation.', ''].join('\n')
const ERRORS = ['# Page: Error Handling', '', '# Error Handling', '',
  'Ky throws HTTPError for non-2xx responses and AggregateError when the retry budget is exhausted, keeping the original cause accessible for debugging.', ''].join('\n')
const LIMITS = ['# Page: Limitations', '', '# Limitations', '',
  'Ky does not support request or response body streaming through the hooks system, and it cannot cancel a download once the response started arriving.', ''].join('\n')

function allPages() {
  return [
    { n: 1, title: 'Overview', text: OVERVIEW },
    { n: 2, title: 'Quick Start', text: QUICKSTART },
    { n: 3, title: 'Comparison and Design Philosophy', text: PHILOSOPHY },
    { n: 4, title: 'Architecture', text: ARCH },
    { n: 5, title: 'Request Options', text: OPTIONS },
    { n: 6, title: 'Error Handling', text: ERRORS },
    { n: 7, title: 'Limitations', text: LIMITS },
  ]
}

test('proseParagraphs: strips headings, code, Relevant-files, images and bullets', () => {
  const paras = proseParagraphs('# Page: T\n\n# T\n\nKy is a tiny library for\nmodern JS.\n\nRelevant files:\n- a.ts\n\n![img](x.png)\n\n```js\nconst x = 1\n```\n\n- Install via npm please.\n')
  assert.deepEqual(paras, ['Ky is a tiny library for modern JS.', 'Install via npm please.'])
})

test('proseParagraphs: drops <details> source lists and file:line citations (LoopForge format)', () => {
  const paras = proseParagraphs('# Page: Overview\n\n# Overview\n\n<details>\n<summary>Relevant source files</summary>\n\nThe following files were used as context for generating this wiki page:\n\n- [.env.example](.env.example)\n- [README.md](README.md)\n\n</details>\n\nKy is a platform for teams [README.md:38](). It unifies **Main Bot** interactions [design.md:1-12]() and more [a.md:1](), [b.md:2]().\n\n- **Backend**: the core engine [server.go:69-96]().\n')
  assert.deepEqual(paras, [
    'Ky is a platform for teams. It unifies Main Bot interactions and more.',
    'Backend: the core engine.',
  ])
})

test('buildBrief: conclusion = overview lead paragraph, clamped to 240', async (t) => {
  const { root, index } = await writeCache(t, 'satori/ky', allPages())
  const brief = await buildBrief(index, root, { now: () => Date.parse('2026-01-20T00:00:00.000Z') })
  assert.equal(brief.repo, 'satori/ky')
  assert.equal(brief.pageCount, 7)
  assert.equal(brief.generatedAt, new Date(Date.parse('2026-01-20T00:00:00.000Z')).toISOString())
  assert.equal(brief.conclusion, 'Ky is a minimal HTTP client built on the modern fetch API. It was created because the official fetch API does not support request cancellation, an optimized retry mechanism, or request timeouts.')
  assert.ok(brief.conclusion.length <= 240)
})

test('buildBrief: exactly 7 sections, fixed titles, numbering', async (t) => {
  const { root, index } = await writeCache(t, 'satori/ky', allPages())
  const brief = await buildBrief(index, root, {})
  assert.deepEqual(brief.sections.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(brief.sections.map((s) => s.title), SECTION_TITLES)
})

test('buildBrief lang=en: English titles, excerpt labels and char hints; zh default untouched', async (t) => {
  const { root, index } = await writeCache(t, 'satori/ky', allPages())
  const brief = await buildBrief(index, root, { lang: 'en' })
  assert.equal(brief.sections.length, 7)
  assert.deepEqual(brief.sections.map((s) => s.title), SECTION_TITLES_EN)
  const byN = Object.fromEntries(brief.sections.map((s) => [s.n, s]))
  assert.ok(byN[2].body.startsWith('[Comparison and Design Philosophy] '), 'EN excerpt label uses ASCII brackets')
  assert.ok(!JSON.stringify(brief).includes('\u3010'), 'no CJK brackets anywhere in the EN brief')
  assert.ok(byN[4].body.startsWith('- Request Options (~'), 's4 EN line format')
  assert.ok(byN[7].body.includes(' (~') && !byN[7].body.includes('\uff08'), 's7 EN char hint')
  const empty = await buildBrief({ repo: 'a/b', fetchedAt: null, totalChars: 0, pages: [] }, root, { lang: 'en' })
  assert.ok(empty.conclusion.includes('a/b') && !/[\u4e00-\u9fff]/.test(empty.conclusion), 'EN fallback conclusion has no Chinese')
  const zh = await buildBrief(index, root, {})
  assert.equal(zh.sections[0].title, SECTION_TITLES[0], 'default lang stays zh')
})

test('buildBrief: sections pick pages by title; no page claimed twice', async (t) => {
  const { root, index } = await writeCache(t, 'satori/ky', allPages())
  const brief = await buildBrief(index, root, {})
  const byN = Object.fromEntries(brief.sections.map((s) => [s.n, s]))
  assert.deepEqual(byN[1].pages, ['Overview'])
  assert.deepEqual(byN[2].pages, ['Comparison and Design Philosophy'])
  assert.ok(byN[2].body.startsWith('【Comparison and Design Philosophy】'), 'excerpt labels the source page')
  assert.deepEqual(byN[3].pages, ['Quick Start'])
  assert.ok(byN[3].body.includes('```js') && byN[3].body.includes("import ky from 'ky'"), 'quick start carries first code block')
  assert.ok(['Request Options', 'Error Handling'].every((x) => byN[4].pages.includes(x)), 's4 map pages')
  assert.ok(byN[4].body.startsWith('- Request Options（约 '), 's4 line format')
  assert.ok(byN[4].body.includes(' 字符'), 's4 char hint')
  assert.deepEqual(byN[5].pages, ['Architecture'])
  assert.deepEqual(byN[6].pages, ['Limitations'])
  const claimed = brief.sections.flatMap((s) => s.pages)
  assert.equal(new Set(claimed).size, claimed.length, 'no page used by two sections')
})

test('buildBrief: platform/engine titles claim s5 even without an Architecture page', async (t) => {
  const pages = [
    { n: 1, title: 'Overview', text: '# Page: Overview\n\n# Overview\n\nLoopForge is a self-hosted orchestration platform for teams. It manages sandboxed workspaces and delivery pipelines.\n\nThe platform is structured into modular layers.\n' },
    { n: 2, title: 'Backend Platform (Go)', text: '# Page: Backend Platform (Go)\n\n# Backend Platform (Go)\n\nThe Go backend hosts the orchestration engine, the HTTP API router and the persistence layer.\n' },
    { n: 3, title: 'Orchestration Engine', text: '# Page: Orchestration Engine\n\n# Orchestration Engine\n\nThe engine schedules runs across runners with checkpointing and approval gates.\n' },
  ]
  const { root, index } = await writeCache(t, 'acme/tf', pages)
  const brief = await buildBrief(index, root, {})
  const byN = Object.fromEntries(brief.sections.map((s) => [s.n, s]))
  assert.ok(byN[5].pages.length >= 1, 's5 claims implementation pages by new title pool')
  assert.ok(byN[5].body, 's5 body present')
})

test('buildBrief: s7 lists every page numbered, overview first', async (t) => {
  const { root, index } = await writeCache(t, 'satori/ky', allPages())
  const brief = await buildBrief(index, root, {})
  const body = brief.sections[6].body
  const lines = body.split('\n')
  assert.equal(lines.length, 7)
  assert.ok(lines[0].startsWith('1. Overview（约 '), 'overview first')
  assert.ok(lines[6].startsWith('7. Limitations（约 '))
})

test('buildBrief: caps — section bodies within maxSectionChars, conclusion within maxConclusionChars', async (t) => {
  const long = '# Page: Overview\n\n# Overview\n\n' + 'sentence about ky. '.repeat(80)
  const { root, index } = await writeCache(t, 'satori/ky', [{ n: 1, title: 'Overview', text: long }, ...allPages().slice(1)])
  const brief = await buildBrief(index, root, { maxSectionChars: 300, maxConclusionChars: 120 })
  assert.ok(brief.conclusion.length <= 120, 'conclusion capped')
  for (const s of brief.sections) {
    if (s.body === null) continue
    assert.ok(s.body.length <= 300, 'section ' + s.n + ' length ' + s.body.length)
  }
})

test('buildBrief: missing page files degrade silently; headings-only overview → fallback conclusion', async (t) => {
  const { root, index } = await writeCache(t, 'x/y', [
    { n: 1, title: 'Overview', text: '# Page: Overview\n\n# Overview\n\n## Sub\n' },
  ])
  await fs.rm(path.join(root, 'x__y', index.pages[0].file))
  const brief = await buildBrief(index, root, {})
  assert.ok(brief.conclusion.startsWith('暂无简介段落'), 'fallback conclusion')
  assert.ok(brief.conclusion.includes('x/y'), 'fallback names the repo for the ask box')
  assert.equal(brief.sections.length, 7)
  assert.equal(brief.sections[0].body, null)
  assert.ok(brief.sections[6].body.startsWith('1. Overview（约 '), 'reading path still lists titles')
})

test('buildBrief: no Overview-like title falls back to first page; empty pages safe', async (t) => {
  const { root, index } = await writeCache(t, 'a/b', [{ n: 1, title: 'Alpha Thing', text: '# Page: Alpha Thing\n\n# Alpha Thing\n\nAlpha Thing is a widget platform for doing widget work well.' }])
  const brief = await buildBrief(index, root, {})
  assert.match(brief.conclusion, /^Alpha Thing is a widget/)
  assert.ok(brief.sections[6].body.startsWith('1. Alpha Thing（约 '), 'single-page repo still gets a reading path')
  const empty = await buildBrief({ repo: 'a/b', fetchedAt: null, totalChars: 0, pages: [] }, root, {})
  assert.equal(empty.pageCount, 0)
  assert.equal(empty.conclusion.includes('a/b'), true)
  assert.equal(empty.sections[6].body, null)
  assert.equal(empty.sections.every((s) => s.body === null || s.body === ''), true)
})

test('parseZhBrief: gap-fills 1..7, strips 一句话： and <details>, fenced ## lines are not headings', () => {
  const md = [
    '<details><summary>Relevant source files</summary>',
    '',
    '- [src/index.ts](src/index.ts)',
    '</details>',
    '',
    '一句话：一个极简 HTTP 客户端。',
    '',
    '## 1. 一句话定位 + 它解决什么问题',
    '第一段正文。',
    '## 4. 核心概念与 API 地图',
    '```md',
    '## 9. 围栏内不算标题',
    '```',
    '## 7. 深入阅读路径',
    '1. Overview',
  ].join('\n')
  const out = parseZhBrief(md, { repo: 'a/b', fetchedAt: 'x', pages: [{ n: 1 }], totalChars: 9 }, { now: () => 0 })
  assert.ok(out, '3 real headings pass the >=2 gate')
  assert.equal(out.repo, 'a/b')
  assert.equal(out.conclusion, '一个极简 HTTP 客户端。')
  assert.equal(out.sections.length, 7)
  assert.equal(out.sections[0].body, '第一段正文。')
  assert.equal(out.sections[1].body, null)
  assert.equal(out.sections[3].title, SECTION_TITLES[3])
  assert.ok(out.sections[3].body.includes('## 9. 围栏内不算标题'), 'fence body preserved as text')
  assert.equal(out.pageCount, 1)
})

test('parseZhBrief: fewer than 2 headings, empty and junk inputs -> null', () => {
  assert.equal(parseZhBrief('only ## 1. x body text without a second heading', {}, {}), null)
  assert.equal(parseZhBrief('', {}, {}), null)
  assert.equal(parseZhBrief(null, {}, {}), null)
})

test('buildZhPrompt pins repo name, Chinese wording and all 7 verbatim headings', () => {
  const p = buildZhPrompt('acme/widgets')
  assert.ok(p.includes('acme/widgets'))
  assert.ok(p.includes('简体中文'))
  assert.ok(p.includes('规模未知'), 'no index stats falls back to the unknown band')
  assert.ok(p.includes('900–1200 字'), 'unknown band stays near the old 1200 cap')
  assert.ok(p.includes('上限 1200 字'))
  SECTION_TITLES.forEach((title, i) => assert.ok(p.includes('## ' + (i + 1) + '. ' + title), 'outline line ' + (i + 1)))
})

test('buildZhPrompt scales the word budget with repo size instead of one global cap', () => {
  const tiny = briefBudget({ pageCount: 4, totalChars: 9000 })
  const huge = briefBudget({ pageCount: 70, totalChars: 900000 })
  assert.equal(tiny.tier, 'xs')
  assert.equal(huge.tier, 'l')
  assert.ok(huge.max > tiny.max, 'a big repo gets a bigger ceiling')
  const pTiny = buildZhPrompt('acme/widgets', { pageCount: 4, totalChars: 9000 })
  const pHuge = buildZhPrompt('acme/widgets', { pageCount: 70, totalChars: 900000 })
  assert.ok(pTiny.includes('小型项目'))
  assert.ok(pHuge.includes('大型项目'))
  assert.ok(pTiny.includes('上限 ' + tiny.max + ' 字'))
  assert.ok(pHuge.includes('上限 ' + huge.max + ' 字'))
  assert.ok(pHuge.includes('70 页'))
  SECTION_TITLES.forEach((title, i) => assert.ok(pHuge.includes('## ' + (i + 1) + '. ' + title), 'outline line ' + (i + 1)))
})

test('briefBudget gives 7 per-section quotas weighted toward API map / architecture / edges', () => {
  for (const idx of [{ pageCount: 4, totalChars: 9000 }, { pageCount: 25, totalChars: 120000 }, { pageCount: 70, totalChars: 900000 }, {}]) {
    const b = briefBudget(idx)
    assert.equal(b.sections.length, 7)
    const sum = b.sections.reduce((n, s) => n + s.words, 0)
    assert.equal(sum, b.target, 'section targets add up to the document target')
    b.sections.forEach((s) => assert.ok(s.min <= s.words && s.words <= s.max, 'target sits inside its band'))
    assert.ok(b.sections[3].words >= b.sections[0].words && b.sections[3].words >= b.sections[6].words, 'API map gets the most room')
    assert.ok(b.sections[6].words <= b.sections[2].words, 'reading path stays short')
  }
})

test('writeZhBrief/readZhBrief roundtrip; refresh (fetchedAt change) invalidates', async (t) => {
  const root = await tempRoot(t)
  const index = { repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z' }
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true })
  assert.equal(await readZhBrief(index, root), null, 'missing file')
  assert.equal(await writeZhBrief(index, root, 'BODY-MD'), true)
  assert.equal(await readZhBrief(index, root), 'BODY-MD')
  const raw = await fs.readFile(path.join(root, 'acme__widgets', BRIEF_ZH_FILE), 'utf8')
  assert.ok(raw.startsWith('<!-- dsh-deepwiki-brief-zh pv=' + BRIEF_ZH_PROMPT_VERSION + ' fetchedAt=2026-01-18T00:00:00.000Z -->\n'))
  // 旧提示词（无 pv）写的缓存不再复用：提示词升级即重生成
  await fs.writeFile(path.join(root, 'acme__widgets', BRIEF_ZH_FILE), '<!-- dsh-deepwiki-brief-zh fetchedAt=2026-01-18T00:00:00.000Z -->\nOLD', 'utf8')
  assert.equal(await readZhBrief(index, root), null, 'unversioned cache must not serve')
  assert.equal(await writeZhBrief(index, root, 'BODY-MD'), true)
  assert.equal(await readZhBrief({ ...index, fetchedAt: '2026-02-02T00:00:00.000Z' }, root), null, 'stale head must not serve')
})

test('stripUpstreamFooter drops the "View this search on DeepWiki" tail', async (t) => {
  const tail = 'View this search on DeepWiki: https://deepwiki.com/search/40f6862d-fa02-444d-8e6a-5497d28578bf'
  const body = '一句话：Ky 是极简 HTTP 客户端。\n\n## 7. 深入阅读路径\n1. Overview'
  assert.equal(stripUpstreamFooter(body + '\n\n' + tail), body + '\n', 'plain tail is removed, body untouched')
  assert.equal(stripUpstreamFooter(body + '\n\n' + tail + '\n'), body + '\n', 'trailing newline tolerated')
  assert.equal(stripUpstreamFooter(body), body, 'no footer -> returned verbatim')
  assert.equal(stripUpstreamFooter(body + '\n\n**View this search on DeepWiki:** [link](https://deepwiki.com/search/abc)'), body + '\n', 'markdown-link variant')
  assert.equal(stripUpstreamFooter(body + '\n\n> View this search on DeepWiki: <https://deepwiki.com/search/abc>'), body + '\n', 'blockquote + angle-bracket variant')
  assert.equal(stripUpstreamFooter(''), '', 'empty stays empty')
  const userRef = '参考 https://deepwiki.com/search/abc 这条链接（未删）'
  assert.equal(stripUpstreamFooter(userRef), userRef, 'links elsewhere in the text are kept')

  // 老缓存已带页脚：读取时过滤，不必等提示词版本变化重新生成
  const root = await tempRoot(t)
  const index = { repo: 'acme/widgets', fetchedAt: '2026-01-18T00:00:00.000Z' }
  await fs.mkdir(path.join(root, 'acme__widgets'), { recursive: true })
  await fs.writeFile(path.join(root, 'acme__widgets', BRIEF_ZH_FILE),
    '<!-- dsh-deepwiki-brief-zh pv=' + BRIEF_ZH_PROMPT_VERSION + ' fetchedAt=2026-01-18T00:00:00.000Z -->\n' + body + '\n\n' + tail + '\n', 'utf8')
  assert.equal(await readZhBrief(index, root), body + '\n', 'legacy cache is served without the tail')
  assert.equal(await writeZhBrief(index, root, body + '\n\n' + tail), true)
  const raw = await fs.readFile(path.join(root, 'acme__widgets', BRIEF_ZH_FILE), 'utf8')
  assert.ok(!raw.includes('deepwiki.com/search'), 'new cache never stores the tail')
})

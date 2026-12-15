import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import vm from 'node:vm'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientSrc = readFileSync(path.join(here, '..', 'client.js'), 'utf8')
// 0.8.0：本地摘录暂时撤出界面（功能保留）。标 [LOCAL_EXCERPT_UI_ON] 的用例在功能重新上架
// （client.js 里 LOCAL_EXCERPT_UI = true）后自动启用；撤下期间由同名的 hidden 用例兜底。
const LOCAL_EXCERPT_UI_ON = /const LOCAL_EXCERPT_UI = true\b/.test(clientSrc)

function grab(name) {
  const marker = 'const ' + name + ' = {'
  const start = clientSrc.indexOf(marker)
  assert.notEqual(start, -1, name + ' dictionary present')
  const brace = start + marker.length - 1
  let depth = 0
  for (let i = brace; i < clientSrc.length; i += 1) {
    const c = clientSrc[i]
    if (c === '{') depth += 1
    else if (c === '}') { depth -= 1; if (depth === 0) return Function('return ' + clientSrc.slice(brace, i + 1))() }
  }
  throw new Error('unbalanced ' + name)
}

function dictPair() {
  return { zh: grab('ZH'), en: grab('EN') }
}

function makeSandbox(extra) {
  const sandbox = Object.assign({
    window: undefined,
    navigator: { language: 'zh-CN' },
    document: { querySelector: () => null, createElement: () => ({ setAttribute() {}, textContent: '' }), head: { appendChild() {} } },
    fetch: () => Promise.reject(new Error('offline')),
    setTimeout, clearTimeout, console,
  }, extra || {})
  delete sandbox.window
  return sandbox
}

test('client boots only with ModuleLoader and registers once', () => {
  let loads = 0
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { loads += 1; assert.equal(spec.id, 'dsh-deepwiki'); assert.equal(typeof spec.factory, 'function') } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  assert.equal(loads, 1)
})

test('client is inert without window', () => {
  const sandbox = makeSandbox()
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
})

test('duplicate factory registration is tolerated, other errors rethrow', () => {
  const s1 = makeSandbox()
  s1.window = { __ModuleLoader__: { load() { throw new Error('duplicate factory registration for id dsh-deepwiki') } } }
  vm.createContext(s1)
  vm.runInContext(clientSrc, s1)
  const s2 = makeSandbox()
  s2.window = { __ModuleLoader__: { load() { throw new Error('something else') } } }
  vm.createContext(s2)
  assert.throws(() => vm.runInContext(clientSrc, s2))
})

// Host re-evals the bundle text in the SAME realm on plugin toggle-on without
// invalidation (2026-11-24 console evidence: Uncaught SyntaxError: Identifier
// 'NS' has already been declared at client.js:1:1, PendingScript stack). Any
// top-level const/let/class therefore kills the whole second execution before
// the factory ever runs — the panel-vanishing bug. one-pack declares NOTHING
// at top level; this test pins that property by evaluating the source twice.
test('re-executing the bundle in the same realm stays safe (host re-evals on toggle)', () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  const sandbox = makeSandbox()
  const seen = new Set()
  let loads = 0
  let module = null
  sandbox.window = {
    __ModuleLoader__: {
      load(spec) {
        if (seen.has(spec.id)) {
          throw new Error('client-modules: duplicate factory registration for "' + spec.id + '" (bundle executed twice without invalidate?)')
        }
        seen.add(spec.id)
        loads += 1
        module = spec.factory((n) => { if (n === 'react') return React; throw new Error('unknown dep ' + n) })
      },
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  vm.runInContext(clientSrc, sandbox)
  assert.equal(loads, 1, 'second execution tolerated as duplicate registration, not a SyntaxError')
  assert.ok(module, 'factory captured from first execution')
})

test('ZH and EN dictionaries have identical keys', () => {
  const { zh, en } = dictPair()
  const a = Object.keys(zh).sort()
  const b = Object.keys(en).sort()
  assert.deepEqual(b, a)
  assert.ok(a.length >= 60, 'dictionary large enough: ' + a.length)
})

test('panel factory mounts: styles, dictionary, sidebar and main registrations', () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  let module = null
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((n) => { if (n === 'react') return React; throw new Error('unknown dep ' + n) }) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  assert.deepEqual(Array.from(module.inject), ['slots', 'locale'])
  assert.deepEqual(Object.keys(module.dictionaries).sort(), ['en', 'zh'])
  const registered = []
  const locale = { getLocale: () => 'zh-CN', register: (ns, a) => registered.push([ns, Object.keys(a).sort()]) }
  const regs = []
  const slots = { register: (spec, icon) => ({ spec, icon }), inject: (owner, fn) => { slots.order = (slots.order || []).concat(owner); regs.push(fn()) } }
  const styleEls = []
  sandbox.document.querySelector = () => null
  sandbox.document.createElement = () => { const el = { setAttribute() {}, textContent: '' }; styleEls.push(el); return el }
  module.apply({ locale, slots, effect: (fn) => fn() })
  assert.deepEqual(slots.order, ['sidebar.panellist', 'main'])
  assert.equal(regs.length, 2)
  const sidebar = regs[0]
  assert.equal(sidebar.spec.id, 'deepwiki')
  assert.equal(sidebar.spec.name, 'sidebar.panellist')
  assert.equal(sidebar.spec.order, 30)
  const main = regs[1]
  assert.equal(main.spec.name, 'main')
  assert.equal(main.spec.key, 'deepwiki')
  assert.deepEqual(registered[0], ['dsh-deepwiki', ['en', 'zh']])
  assert.equal(styleEls.length, 1)
  assert.match(styleEls[0].textContent, /dw-panel/)
  const zh = dictPair().zh
  assert.equal(sidebar.spec.label(), zh.nav)
})

test('panel language follows the host locale live: one t instance flips en<->zh, no remount needed', () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  const nodes = []
  React.createElement = (type, props, ...kids) => {
    const n = { type, props: props || {}, kids: kids.flat(2) }
    nodes.push(n)
    if (typeof type === 'function' && type.prototype && typeof type.prototype.render === 'function') {
      type.prototype.render.call({ props: n.props, state: {} })
    } else if (typeof type === 'function' && type !== React.Component) {
      type(n.props)
    }
    return n
  }
  let module = null
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((q) => (q === 'react' ? React : null)) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  let lang = 'en-US'
  const slots = { register: (spec, icon) => ({ spec, icon }), inject: (_o, fn) => { slots.reg = fn() } }
  module.apply({ locale: { getLocale: () => lang, register() {} }, slots, effect: (fn) => fn() })
  const { zh, en } = dictPair()
  const main = slots.reg // last inject = main slot
  const t = main.spec.inject().t
  assert.equal(t('subtitle'), en.subtitle, 'host English -> English strings')
  assert.equal(t.lang, 'en', 'lang getter drives the /brief lang param')
  lang = 'zh-CN'
  assert.equal(t('subtitle'), zh.subtitle, 'same t instance switches to Chinese without re-running apply')
  assert.equal(t.lang, 'zh')
  lang = 'en'
  assert.equal(t('subtitle'), en.subtitle, 'switching back works too')
  // Panel chrome renders English when the host is English (placeholder + tooltips)
  main.icon({ t })
  assert.ok(nodes.some((n) => (n.kids || []).some((k) => k === en.subtitle)), 'English subtitle rendered')
  assert.ok(!nodes.some((n) => (n.kids || []).some((k) => k === zh.subtitle)), 'no Chinese subtitle in EN mode')
  assert.ok(nodes.some((n) => n.props.title === en['settings']), 'English settings tooltip')
})

test('apply survives host re-activation with services half-mounted (toggle off/on)', () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  let module = null
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((n) => { if (n === 'react') return React; throw new Error('unknown dep ' + n) }) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  const regs = []
  const slots = { register: (spec) => ({ spec }), inject: (owner, fn) => { regs.push(fn()) } }
  // ctx like a half-rebuilt activation: reading locale throws, effect missing
  const halfCtx = new Proxy({ slots }, {
    get(target, key) {
      if (key === 'locale') throw new Error('service not ready: locale')
      if (key === 'effect') return undefined
      if (key in target) return target[key]
      throw new Error('no such property ' + String(key))
    },
  })
  module.apply(halfCtx)
  assert.equal(regs.length, 2, 'both slot registrations survive a throwing ctx.locale')
  assert.equal(regs[0].spec.id, 'deepwiki')
  assert.equal(regs[1].spec.key, 'deepwiki')
  // t falls back to built-in zh dictionary: label resolves, no raw key echo
  assert.equal(regs[0].spec.label(), dictPair().zh.nav)
})

test('panel renders quiet catalog: brand header, fetch bar, skeleton rows, off-canvas settings', () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  const nodes = []
  React.createElement = (type, props, ...kids) => {
    const n = { type, props: props || {}, kids: kids.flat(2) }
    nodes.push(n)
    if (typeof type === 'function' && type.prototype && typeof type.prototype.render === 'function') {
      type.prototype.render.call({ props: n.props, state: {} })
    } else if (typeof type === 'function' && type !== React.Component) {
      type(n.props)
    }
    return n
  }
  let module = null
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((n) => (n === 'react' ? React : null)) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  const slots = { register: (spec, icon) => ({ spec, icon }), inject: (_o, fn) => { slots.reg = fn() } }
  module.apply({ locale: { getLocale: () => 'zh', register() {} }, slots, effect: (fn) => fn() })
  const panel = slots.reg.icon
  const zh = dictPair().zh
  panel({ t: (k) => zh[k] || k })
  assert.ok(!nodes.some((n) => n.type === 'table'), 'no table on the main screen')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-config-grid'), 'config fields not resident')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-card'), 'no card soup')
  const input = nodes.find((n) => n.type === 'input' && n.props.placeholder === zh['fetch.placeholder'])
  assert.ok(input, 'fetch input present')
  assert.ok(nodes.some((n) => n.props.className === 'dw-home-col'), 'home content lives in one column: recent list shares the search-box width')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-brief'), 'no brief card before a repo is focused')
  assert.ok(nodes.some((n) => n.props.title === zh['settings']), 'settings gear button')
  assert.ok(nodes.some((n) => n.props.title === zh['table.reload']), 'reload button in header')
  assert.ok(nodes.some((n) => n.props.title === zh['history']), 'history entry top-right')
  assert.ok(!nodes.some((n) => n.props.title === zh['back']), 'no back button on home')
  assert.ok(nodes.some((n) => typeof n.props.className === 'string' && n.props.className.indexOf('dw-skel') === 0), 'skeleton rows while loading')
  // Vertical centering: the column fills the viewport; the fetch box holds the
  // top auto margin and the LAST visible child (list / qa / empty, via the base
  // rules' margin-bottom:auto) the bottom one, so box+list center as one group
  // with the list directly under the box. Long content collapses to flow.
  assert.match(clientSrc, /\.dw-home-col \{[^}]*flex:1 1 auto/, 'home column fills the remaining viewport height')
  assert.match(clientSrc, /\.dw-home-col > \.dw-fetch-wrap \{[^}]*margin:auto 0 0/, 'top auto margin centers the search box with the list right below it')
  assert.doesNotMatch(clientSrc, /\.dw-home-col > \.dw-sec-label \{[^}]*margin-top:auto/, 'recent list is not pinned to the viewport bottom')
  // 0.9.0: 追问历史只在速览页的悬浮框里，主界面不再开线程。
  assert.doesNotMatch(clientSrc, /\.dw-home-col > \.dw-qa \{/, 'home column no longer hosts a QA thread')
  assert.doesNotMatch(clientSrc, /focus && qa\.length/, 'no QA branch left in the home ternary chain')
  assert.match(clientSrc, /openBrief\(focus\)\s*\n\s*runAsk\(q, focus\)/, 'a question typed on home opens the brief so the answer is visible there')
  assert.doesNotMatch(clientSrc, /className: 'dw-list dw-list-skel'/, 'skeleton list is a plain dw-list (base bottom-auto applies)')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-foot'), 'footer not on main screen')
  assert.ok(!nodes.some((n) => n.type === 'img' && String(n.props.src).includes('wzvx.png')), 'no avatar on main screen')
})

function bootModule(React, extra) {
  let module = null
  const sandbox = makeSandbox(extra)
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((q) => (q === 'react' ? React : null)) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  module.apply({ locale: { getLocale: () => 'zh', register() {} }, slots: { register: (s) => s, inject: () => {} }, effect: (fn) => fn() })
  return module
}

const collectReact = () => {
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(2) }),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  const nodes = []
  React.createElement = (type, props, ...kids) => {
    const n = { type, props: props || {}, kids: kids.flat(2) }
    nodes.push(n)
    if (typeof type === 'function' && (!type.prototype || !type.prototype.render)) type(n.props)
    return n
  }
  return { React, nodes }
}

test('0.3.0 dictionaries carry brief/qa keys in both languages', () => {
  const { zh, en } = dictPair()
  for (const k of ['brief.title', 'brief.loading', 'brief.exit', 'brief.empty', 'ask.btn',
    'qa.placeholder', 'qa.noRepo', 'qa.asking', 'qa.source.upstream', 'qa.source.local',
    'qa.evidence', 'qa.clear', 'err.BAD_QUESTION', 'act.brief',
    'brief.src.cache', 'brief.src.upstream', 'brief.src.local']) {
    assert.ok(zh[k], k + ' in ZH')
    assert.ok(en[k], k + ' in EN')
  }
  assert.match(zh['qa.placeholder'], /\{repo\}/)
  assert.match(en['qa.placeholder'], /\{repo\}/)
})

test('parseRepo strips all whitespace before owner/repo matching (search box, one input two jobs)', () => {
  const { React } = collectReact()
  const module = bootModule(React)
  const { parseRepo } = module.__internals
  assert.equal(parseRepo('  satori / ky  '), 'satori/ky')
  assert.equal(parseRepo('satori\n/\nky'), 'satori/ky')
  assert.equal(parseRepo('satori/ky'), 'satori/ky')
  assert.equal(parseRepo('how does retry work?'), null)
  assert.equal(parseRepo('a/b/c'), null)
  assert.equal(parseRepo('.git/x'), null)
  assert.equal(parseRepo(''), null)
  assert.equal(parseRepo(null), null)
})

test('normalizeBriefData wraps a pre-wrap server payload so the brief modal never renders empty', () => {
  const { React } = collectReact()
  const module = bootModule(React)
  const { normalizeBriefData } = module.__internals
  const legacy = { repo: 'acme/widgets', conclusion: 'C', sections: [{ n: 1, title: 'S', body: 'B', pages: [] }] }
  const wrapped = normalizeBriefData(legacy)
  assert.equal(wrapped.source, 'local')
  assert.equal(wrapped.brief, legacy, 'legacy brief body carried through unchanged')
  const modern = { kind: 'zh', source: 'cache', note: null, brief: { repo: 'a/b' } }
  assert.equal(normalizeBriefData(modern), modern, 'already-wrapped payload passes through')
  assert.equal(normalizeBriefData(null).brief, null)
})

test('BriefCard renders conclusion, 7-section bodies and the empty fallback', () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: {
      repo: 'acme/widgets',
      conclusion: 'A minimal HTTP client.',
      sections: [
        { n: 1, title: zh['brief.title'] ? '一句话定位 + 它解决什么问题' : 'S1', body: 'Body one.', pages: ['Overview'] },
        { n: 2, title: '核心理念', body: null, pages: [] },
      ],
    },
    onExit: () => {},
  })
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief'), 'card container has its own exact class')
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief-concl' && n.kids.includes('A minimal HTTP client.')), 'one-sentence conclusion rendered')
  assert.equal(nodes.filter((n) => n.props.className === 'dw-brief-sec').length, 2, 'one details row per section')
  assert.ok(!nodes.some((n) => n.type === 'details' || n.type === 'summary'), 'no collapsible details/summary: always-expanded static sections only')
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief-sum'), 'static section title row rendered')
  assert.ok(nodes.some((n) => typeof n.props.className === 'string' && n.props.className.includes('dw-brief-exit')), 'exit button releases the focus')
  assert.ok(nodes.some((n) => n.kids.includes(zh['brief.empty'])), 'bodyless section falls back to placeholder text')
})

test('BriefCard compact mode drops the head for the modal container', () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: { repo: 'acme/widgets', conclusion: 'C', sections: [{ n: 1, title: 'S1', body: 'B', pages: [] }] },
    compact: true,
  })
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief'), 'card container still renders')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-brief-head'), 'compact hides the head; modal provides title/close')
})

test('mdInline/mdBlocks render the standalone markdown subset (client must not depend on host primitives)', () => {
  const { React } = collectReact()
  const module = bootModule(React)
  const { mdInline, mdBlocks } = module.__internals
  const inl = mdInline('Use `ky.extend()` for **bold** plus [docs](https://e.dev) and [README.md:38]()', 'x')
  assert.ok(inl.some((n) => n && n.type === 'code' && n.kids.includes('ky.extend()')))
  assert.ok(inl.some((n) => n && n.type === 'strong' && n.kids.includes('bold')))
  assert.ok(inl.some((n) => n && n.type === 'a' && n.props.href === 'https://e.dev'))
  assert.ok(inl.some((n) => n && n.type === 'code' && n.kids.includes('README.md:38')), 'file:line citation renders as inline code')
  const blocks = mdBlocks('# Head\nplain line one\nline two\n\n- a\n- b\n\n1. x\n\n> quote\n\n```js\nconst a = 1\n```\n\n---')
  assert.ok(blocks.some((n) => n.props.className === 'dw-md-h' && n.kids.includes('Head')))
  assert.ok(blocks.some((n) => n.props.className === 'dw-md-p' && n.kids.includes('plain line one line two')))
  const ul = blocks.find((n) => n.type === 'ul')
  assert.ok(ul && ul.kids.filter((k) => k && k.type === 'li').length === 2)
  const ol = blocks.find((n) => n.type === 'ol')
  assert.ok(ol && ol.kids.filter((k) => k && k.type === 'li').length === 1)
  assert.ok(blocks.some((n) => n.props.className === 'dw-md-bq' && n.kids.includes('quote')))
  assert.ok(blocks.some((n) => n.props.className === 'dw-md-pre' && n.kids.some((k) => k && k.type === 'code' && k.kids.includes('const a = 1'))), 'mermaid/js fences render as code blocks')
  assert.ok(blocks.some((n) => n.props.className === 'dw-md-hr'))
})

test('BriefCard surfaces note + source chip from the wrapped /brief result', () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: { repo: 'acme/widgets', conclusion: 'C', sections: [] },
    source: 'local',
    note: '中文速览生成失败（HTTP 500），已回退本地摘录',
    compact: true,
  })
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief-src' && n.kids.includes(zh['brief.src.local'])))
  assert.ok(nodes.some((n) => n.props.className === 'dw-qa-note' && n.kids.includes('中文速览生成失败（HTTP 500），已回退本地摘录')))
})


test('settings modal holds config fields, maintenance actions and the footer', () => {
  const React = {
    createElement: () => ({}),
    Component: class { constructor(p) { this.props = p; this.state = {} } },
    useState: (v) => [v, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  }
  const nodes = []
  React.createElement = (type, props, ...kids) => {
    const n = { type, props: props || {}, kids: kids.flat(2) }
    nodes.push(n)
    if (typeof type === 'function' && (!type.prototype || !type.prototype.render)) type(n.props)
    return n
  }
  let module = null
  const sandbox = makeSandbox()
  sandbox.window = { __ModuleLoader__: { load(spec) { module = spec.factory((q) => (q === 'react' ? React : null)) } } }
  vm.createContext(sandbox)
  vm.runInContext(clientSrc, sandbox)
  module.apply({ locale: { getLocale: () => 'zh', register() {} }, slots: { register: (s) => s, inject: () => {} }, effect: (fn) => fn() })
  const zh = dictPair().zh
  module.__components.SettingsModal({
    t: (k) => zh[k] || k,
    config: { current: {}, defaults: {}, ranges: { ttlDays: [1, 90], pageMaxChars: [1000, 60000], askTimeoutMs: [5000, 300000] } },
    inputs: { ttlDays: '7', pageMaxChars: '18000', askTimeoutMs: '90000' },
    setInputs: () => {},
    saveConfig: () => {},
    busy: {},
    meta: { dataDir: 'C:/tmp/deepwiki', version: '0.2.0' },
    onClose: () => {},
    onCleanup: () => {},
  })
  assert.ok(nodes.some((n) => n.props.className === 'dw-sfield'), 'config fields inside modal')
  assert.ok(nodes.some((n) => n.props.className === 'dw-maint'), 'maintenance inside modal')
  const foot = nodes.filter((n) => n.props.className === 'dw-foot')
  assert.equal(foot.length, 1, 'footer once inside modal')
  assert.ok(nodes.some((n) => n.type === 'img' && String(n.props.src).includes('wzvx.png')), 'avatar inside modal')
  assert.ok(nodes.some((n) => n.type === 'a' && String(n.props.href).endsWith('/issues')), 'feedback link inside modal')
})

// ==== 0.5.0: 速览来源开关（官方问答 <-> 本地摘录） ====

function fakeStore() {
  const map = new Map()
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)) } }
}

test('0.5.0 dictionaries carry the brief source-toggle keys in both languages', () => {
  const { zh, en } = dictPair()
  for (const k of ['brief.mode.title', 'brief.mode.official', 'brief.mode.local',
    'brief.mode.tip.official', 'brief.mode.tip.local', 'brief.loading.local']) {
    assert.ok(zh[k], k + ' in ZH')
    assert.ok(en[k], k + ' in EN')
  }
  assert.notEqual(zh['brief.loading'], zh['brief.loading.local'], 'the local path must not advertise a 1-2 minute wait')
  assert.match(zh['brief.mode.tip.official'], /分钟|上游/)
})

test('brief source preference persists in localStorage and survives junk', () => {
  const { React } = collectReact()
  const store = fakeStore()
  const module = bootModule(React, { localStorage: store })
  const { readBriefSource, writeBriefSource, BRIEF_SOURCE_KEY } = module.__internals
  assert.equal(BRIEF_SOURCE_KEY, 'dsh-deepwiki.briefSource')
  assert.equal(readBriefSource(), 'official', 'unset preference keeps the 0.3/0.4 behaviour')
  writeBriefSource('local')
  assert.equal(store.map.get(BRIEF_SOURCE_KEY), 'local')
  assert.equal(readBriefSource(), 'local')
  store.map.set(BRIEF_SOURCE_KEY, 'garbage')
  assert.equal(readBriefSource(), 'official', 'a tampered value falls back to official')
  writeBriefSource('bogus')
  assert.equal(store.map.get(BRIEF_SOURCE_KEY), 'official', 'never persist an unknown mode')
})

test('brief source helpers survive a missing or hostile localStorage (vm realms, privacy mode)', () => {
  const { React } = collectReact()
  const absent = bootModule(React)
  assert.equal(absent.__internals.readBriefSource(), 'official', 'no localStorage in the realm -> default, no throw')
  absent.__internals.writeBriefSource('local')
  const hostile = bootModule(React, { localStorage: { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } } })
  assert.equal(hostile.__internals.readBriefSource(), 'official')
  hostile.__internals.writeBriefSource('local')
})

test('briefRequestBody normalizes the toggle before it reaches /brief', () => {
  const { React } = collectReact()
  const module = bootModule(React)
  const b = module.__internals.briefRequestBody
  // {...} spread: objects built inside the vm realm have that realm's Object.prototype,
  // so strict deepEqual would fail on structure-equal-but-cross-realm values.
  assert.deepEqual({ ...b('acme/widgets', 'zh', false, 'local') }, { repo: 'acme/widgets', lang: 'zh', force: false, source: 'local' })
  assert.deepEqual({ ...b('acme/widgets', 'zh', true, 'official') }, { repo: 'acme/widgets', lang: 'zh', force: true, source: 'official' })
  assert.equal(b('acme/widgets', 'zh', false, undefined).source, 'official', 'missing source stays official')
  assert.equal(b('acme/widgets', 'zh', false, 'garbage').source, 'official')
  assert.equal(b('acme/widgets', undefined, false, 'local').lang, 'zh', 'undefined panel language -> zh')
  assert.equal(b('acme/widgets', 'en', false, 'official').source, 'official', 'en is answered locally by the server; the client must not fake the mode')
})

test('BriefCard hides the 本地摘录 source toggle while the feature is parked', { skip: LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  assert.equal(module.__internals.LOCAL_EXCERPT_UI, false, 'UI flag is off')
  const zh = dictPair().zh
  const clicked = []
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: { repo: 'acme/widgets', conclusion: 'C', sections: [] },
    source: 'zh', note: null, mode: 'official', onMode: (v) => clicked.push(v), onExit: () => {},
  })
  assert.equal(nodes.filter((n) => n.props.className === 'dw-seg').length, 0, 'no 速览来源 control on the page')
  assert.equal(nodes.filter((n) => n.props.className === 'dw-seg-btn').length, 0, 'so no 本地摘录 button either')
  assert.deepEqual(clicked, [], 'nothing for the user to switch to')
  // 功能先不删：来源归一化、加载文案与本地分支都还在，只是页面不再暴露入口。
  assert.equal(module.__internals.normalizeBriefSource('local'), 'local')
  assert.equal(module.__internals.briefLoadingKey('local', 'ai'), 'brief.loading.localAi')
  assert.ok(clientSrc.includes("onMode('local')"), 'the local choice branch stays in the code')
})

test('BriefCard renders the source segmented control with the active mode pressed [LOCAL_EXCERPT_UI_ON]', { skip: !LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  const clicked = []
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: { repo: 'acme/widgets', conclusion: 'C', sections: [] },
    source: 'zh', note: null, mode: 'official', onMode: (v) => clicked.push(v), onExit: () => {},
  })
  const seg = nodes.find((n) => n.props.className === 'dw-seg')
  assert.ok(seg, 'segmented control in the brief header')
  assert.equal(seg.props['aria-label'], zh['brief.mode.title'])
  const btns = nodes.filter((n) => n.props.className === 'dw-seg-btn')
  assert.equal(btns.length, 2, 'exactly two choices')
  assert.deepEqual(btns.map((n) => n.props['aria-pressed']), ['true', 'false'], 'official active by default')
  assert.deepEqual(btns.map((n) => n.kids.flat(2).join('')), [zh['brief.mode.official'], zh['brief.mode.local']])
  btns[1].props.onClick()
  assert.deepEqual(clicked, ['local'], 'clicking the local choice asks the panel to re-run the brief locally')
})

test('BriefCard hides the toggle for English panels and for callers that cannot switch', () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const en = dictPair().en
  const enT = Object.assign((k) => en[k] || k, { lang: 'en' })
  module.__components.BriefCard({
    t: enT, brief: { repo: 'acme/widgets', conclusion: 'C', sections: [] },
    source: 'local', note: null, mode: 'official', onMode: () => {}, onExit: () => {},
  })
  assert.ok(!nodes.some((n) => n.props.className === 'dw-seg'), 'en panels always get the local excerpt, so no switch to offer')
  // Same React: __components renders through the module's own createElement, so the
  // second render must land in the same nodes array to be observable.
  const zh = dictPair().zh
  module.__components.BriefCard({ t: (k) => zh[k] || k, brief: { repo: 'a/b', conclusion: 'C', sections: [] }, onExit: () => {} })
  assert.ok(nodes.some((n) => n.props.className === 'dw-brief'), 'card itself still renders without the toggle')
  assert.equal(nodes.filter((n) => n.props.className === 'dw-seg').length, 0, 'no control without an onMode handler')
})

test('panel wiring: choice is read on open, written on switch, and the styles stay on tokens', () => {
  assert.ok(clientSrc.includes('body: briefRequestBody(repo, t.lang, force, mode)'), '/brief body carries the normalized source')
  assert.ok(clientSrc.includes("const mode = normalizeBriefSource(source)"), 'the mode is normalized once, in runBrief')
  assert.ok(clientSrc.includes("Math.min(240000, (Number(cfg.aiTimeoutMs) || 90000) * 3 + 20000)"), 'local mode budgets up to four synthesis calls, capped at 4 minutes')
  assert.ok(clientSrc.includes("(Number(cfg.translateTimeoutMs) || 60000) + 20000"), 'translate-only mode still budgets the translate timeout')
  assert.ok(clientSrc.includes("t(briefLoadingKey(briefSource,"), 'the spinner text follows the processing mode')
  assert.ok(clientSrc.includes("(Number(cfg.askTimeoutMs) || Number(meta.askTimeoutMs) || 90000) + 25000"), 'official mode still budgets the ask timeout')
  assert.ok(clientSrc.includes("api('/llm-models').catch(() => null)"), 'the model probe never blocks the panel')
  assert.ok(clientSrc.includes('provider: brief.data.provider'), 'the card shows which translator produced the text')
  assert.ok(clientSrc.includes('tr: trInfo,'), 'settings receive the probe result')
  assert.ok(clientSrc.includes('selectField(trKey,') && clientSrc.includes('selectField(modelKey,'), 'processing mode + model are choosable in settings')
  assert.ok(clientSrc.includes("const legacyTr = !(tr && Array.isArray(tr.aiProviders))"), 'a 0.6 backend without ai* still renders the old choices')
  assert.ok(clientSrc.includes('field(timeoutKey, t(' ), 'the timeout that applies to the chosen mode is editable')
  assert.match(clientSrc, /\.dw-ssel \{[^}]*min\(230px,46%\)/, 'select keeps the token-driven field geometry')
  assert.ok(clientSrc.includes("const [briefSource, setBriefSource] = useState(LOCAL_EXCERPT_UI ? readBriefSource() : 'official')"), 'panel seed reads the stored preference only while the local entry is on the page')
  assert.ok(clientSrc.includes('setBriefSource(mode)') && clientSrc.includes('writeBriefSource(mode)'), 'switching updates state and persists it in one step')
  assert.ok(clientSrc.includes('runBrief(repo, false, briefSource)'), 'opening the brief applies the stored preference')
  assert.ok(clientSrc.indexOf('writeBriefSource(mode)') < clientSrc.indexOf('const chooseBriefSource') + 900, 'persistence happens inside the chooser, not somewhere unreachable')
  assert.match(clientSrc, /\.dw-seg \{[^}]*var\(--dsw-alias-bg-layer-2/, 'segment track uses design tokens only')
  assert.match(clientSrc, /\.dw-seg-btn\[aria-pressed="true"\] \{/, 'active choice has a pressed style')
  assert.doesNotMatch(clientSrc, /sessionStorage/, 'preference is a per-browser default, not per-session')
})
function fakeT(dict, lang) {
  const t = (key, vars) => Object.keys(vars || {}).reduce((s, k) => s.split('{' + k + '}').join(String(vars[k])), dict[key] || key)
  t.lang = lang
  return t
}

const TR_CFG_OK = {
  current: { ttlDays: 7, pageMaxChars: 18000, askTimeoutMs: 90000, translateProvider: 'hosted', translateModel: 'auto', translateTimeoutMs: 60000, aiProvider: 'ai', aiModel: 'auto', aiTimeoutMs: 90000 },
  defaults: {},
  ranges: { ttlDays: [1, 90], pageMaxChars: [1000, 60000], askTimeoutMs: [5000, 300000], translateTimeoutMs: [5000, 300000], aiTimeoutMs: [5000, 300000] },
}
const AI_PROBE = (over = {}) => ({
  llmReady: true, deeplReady: false,
  providers: ['auto', 'hosted', 'deepl-free'],
  aiProviders: ['ai', 'deepl', 'off'],
  models: [{ provider: 'deepseek', providerName: 'DeepSeek', model: 'deepseek-flash', modelName: 'Flash' }],
  current: { provider: 'hosted', model: 'auto', timeoutMs: 60000 },
  ai: { provider: 'ai', model: 'auto', timeoutMs: 90000 },
  ...over,
});

test('0.8.0 dictionaries carry the follow-up ask keys in both languages', () => {
  const { zh, en } = dictPair()
  for (const k of ['qa.followTitle', 'qa.followPlaceholder', 'qa.count', 'qa.send']) {
    assert.ok(zh[k], 'zh ' + k)
    assert.ok(en[k], 'en ' + k)
  }
  assert.match(zh['qa.followPlaceholder'], /Enter/, 'the placeholder teaches the Enter shortcut')
  assert.match(en['qa.followPlaceholder'], /Enter to send/, 'EN teaches the Enter shortcut too')
})

function memoryStorage() {
  const map = new Map()
  return {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)) },
      removeItem: (k) => { map.delete(k) },
      get length() { return map.size },
      key: (i) => Array.from(map.keys())[i] ?? null,
    },
    map,
  }
}

test('follow-up history is stored per repo in localStorage and survives a panel remount', () => {
  const { React } = collectReact()
  const { localStorage, map } = memoryStorage()
  const m1 = bootModule(React, { localStorage })
  const { QA_STORE_PREFIX, QA_MAX } = m1.__internals
  m1.__internals.writeQaHistory('a/b', [
    { id: 'q1', q: '怎么缓存？', answer: '写盘', source: 'local', repo: 'a/b', pending: true },
    { q: '第二个问题', error: 'boom', repo: 'a/b' },
  ])
  assert.ok(map.has(QA_STORE_PREFIX + 'a/b'), 'per-repo key in storage')
  assert.equal(m1.__internals.readQaHistory('c/d').length, 0, 'a different repo starts empty')
  // 切页会卸载组件：新模块实例只能靠 localStorage 把线程读回来
  const m2 = bootModule(React, { localStorage })
  const back = m2.__internals.readQaHistory('a/b')
  assert.equal(back.length, 2)
  assert.equal(back[0].q, '怎么缓存？')
  assert.equal(back[0].answer, '写盘')
  assert.ok(!('pending' in back[0]), 'pending is a UI-only state and never hits storage')
  assert.equal(back[1].error, 'boom')
  const many = []
  for (let i = 0; i < QA_MAX + 5; i += 1) many.push({ q: 'q' + i })
  m1.__internals.writeQaHistory('a/b', many)
  assert.equal(m1.__internals.readQaHistory('a/b').length, QA_MAX, 'history is capped')
  m1.__internals.writeQaHistory('a/b', [])
  assert.ok(!map.has(QA_STORE_PREFIX + 'a/b'), 'clearing drops the storage key too')
})

test('follow-up storage survives missing/hostile localStorage and junk payloads', () => {
  const { React } = collectReact()
  const bare = bootModule(React)
  assert.equal(bare.__internals.readQaHistory('a/b').length, 0, 'no localStorage in the realm -> empty, no throw')
  bare.__internals.writeQaHistory('a/b', [{ q: 'x' }])
  assert.equal(bare.__internals.readQaHistory('a/b').length, 1, 'the in-session memo still works without storage')
  const hostile = bootModule(React, {
    localStorage: { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } },
  })
  assert.equal(hostile.__internals.readQaHistory('a/b').length, 0, 'privacy mode is not a crash')
  hostile.__internals.writeQaHistory('a/b', [{ q: 'x' }])
  assert.equal(hostile.__internals.readQaHistory('a/b').length, 1, 'writes degrade to the memo')
  const junk = bootModule(React, {
    localStorage: { getItem: () => '{not json', setItem() {}, removeItem() {} },
  })
  assert.equal(junk.__internals.readQaHistory('a/b').length, 0, 'junk in storage is ignored, not fatal')
  assert.equal(junk.__internals.normalizeQaItem({ answer: 'no question' }), null, 'entries without a question are dropped')
})

test('follow-up history expires with the same TTL as the repo cache', () => {
  const { React } = collectReact()
  const { localStorage } = memoryStorage()
  const m = bootModule(React, { localStorage })
  const DAY = 86400000
  const now = Date.parse('2026-01-20T00:00:00Z')
  const key = m.__internals.QA_STORE_PREFIX + 'a/b'
  localStorage.setItem(key, JSON.stringify([
    { q: '旧问题', ts: now - 8 * DAY },
    { q: '边界问题', ts: now - 7 * DAY },
    { q: '新问题', ts: now - DAY },
  ]))
  const kept = m.__internals.readQaHistory('a/b', { ttlDays: 7, now })
  assert.equal(kept.length, 2, 'entries older than the cache TTL are dropped, the boundary is kept')
  assert.equal(kept.map((i) => i.q).join('|'), '边界问题|新问题')
  assert.equal(JSON.parse(localStorage.getItem(key)).length, 2, 'the pruned list is written back')
  // 缓存有效期可配，历史跟着同一个 ttlDays 走。
  localStorage.setItem(key, JSON.stringify([{ q: '三天前', ts: now - 3 * DAY }]))
  const m2 = bootModule(React, { localStorage })
  assert.equal(m2.__internals.readQaHistory('a/b', { ttlDays: 1, now }).length, 0, 'a 1-day cache TTL expires a 3-day-old question')
  // 仓库删除/清理时整桶删；全清连存储键一起删。
  m2.__internals.writeQaHistory('a/b', [{ q: '在', ts: now }], { ttlDays: 7, now })
  m2.__internals.writeQaHistory('c/d', [{ q: '在', ts: now }], { ttlDays: 7, now })
  m2.__internals.purgeQaHistory('a/b', { ttlDays: 7, now })
  assert.ok(!localStorage.getItem(key), 'deleting one repo drops only its bucket')
  assert.ok(localStorage.getItem(m2.__internals.QA_STORE_PREFIX + 'c/d'), 'other buckets are untouched')
  m2.__internals.clearQaHistory()
  assert.ok(!localStorage.getItem(m2.__internals.QA_STORE_PREFIX + 'c/d'), 'cleanup all drops every bucket')
})

test('history renders inline under the brief and the sticky composer sends on Enter', () => {
  const { React, nodes } = collectReact()
  const { localStorage } = memoryStorage()
  const module = bootModule(React, { localStorage })
  const t = fakeT(dictPair().zh, 'zh')
  module.__internals.writeQaHistory('a/b', [
    { id: 'q1', q: '怎么缓存？', answer: '**写盘**', source: 'local', evidence: [{ n: 2, title: 'Cache', snippet: 'disk' }] },
  ])
  const asked = []
  const render = () => module.__components.BriefAsk({ t, repo: 'a/b', busy: false, onAsk: (q) => asked.push(q) })
  // 历史是正常流里的一段，不属于悬浮的输入框
  nodes.length = 0
  module.__components.BriefAskHistory({ t, items: module.__internals.readQaHistory('a/b'), onClear: () => {} })
  assert.ok(nodes.some((n) => n.props.className === 'dw-ask-hist'), 'history block renders inline')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-ask'), 'the composer is not part of the history block')
  assert.ok(nodes.some((n) => n.props.className === 'dw-qa-item'), 'previous Q&A stays on screen')
  assert.ok(nodes.some((n) => (n.kids || []).includes('怎么缓存？')), 'the stored question renders')
  assert.ok(nodes.some((n) => n.props.className === 'dw-ask-count' && (n.kids || []).includes('共 1 条')), 'the history head counts the cached questions')
  nodes.length = 0
  render()
  assert.ok(nodes.some((n) => n.props.className === 'dw-ask'), 'composer renders')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-qa-item'), 'composer holds only the input row')
  // 输入框和主界面同一条胶囊搜索栏：.dw-fetch 容器 + .dw-input + 圆形 .dw-fetch-btn
  assert.ok(nodes.some((n) => n.props.className === 'dw-fetch' && n.props.id === 'dsh-dw-ask'), 'composer reuses the home fetch bar shell')
  assert.ok(nodes.some((n) => n.props.className === 'dw-fetch-btn'), 'round arrow button like the home screen')
  const input = () => nodes.filter((n) => n.type === 'input').pop()
  assert.ok(input(), 'question input present')
  assert.equal(input().props.className, 'dw-input')
  assert.equal(input().props.value, '', 'a fresh draft starts empty')
  // 草稿存在模块级 qaDrafts 里：模拟重挂载后再输入，值还在
  input().props.onChange({ target: { value: ' 还有呢？ ' } })
  nodes.length = 0
  render()
  assert.equal(input().props.value, ' 还有呢？ ', 'the draft survives a remount too')
  input().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  assert.deepEqual(asked, ['还有呢？'], 'Enter sends the trimmed question')
})

test('the brief page docks the follow-up box at the bottom and keeps history out of home', () => {
  assert.match(clientSrc, /h\('div', \{ className: 'dw-brief-stack' \},\s*h\(BriefCard[\s\S]{0,600}?h\(BriefAskHistory, \{ t, items: qaFor\(briefOpen\)[\s\S]{0,200}?h\(BriefAsk, \{ t, repo: briefOpen/, 'history sits under the card and the composer after it')
  assert.match(clientSrc, /\.dw-ask-hist \{[^}]*padding-top:14px/, 'history is a normal-flow block under the brief')
  assert.doesNotMatch(clientSrc, /\.dw-ask-hist \{[^}]*position:sticky/, 'history is not pinned: it scrolls with the page')
  assert.match(clientSrc, /\.dw-ask \{[^}]*position:sticky[^}]*bottom:12px/, 'only the composer sticks to the panel bottom')
  assert.ok(clientSrc.includes("const qaFor = (repo) => (repo ? qaMap[repo] || readQaHistory(repo, qaOpts) : [])"), 'history is read back from the store on remount')
  assert.ok(clientSrc.includes('qaPushPending(repo,') && clientSrc.includes('qaSettle(repo, id,'), 'pending bubble then settled answer, both written through')
  assert.ok(clientSrc.includes('purgeQaHistory(repo, qaOpts)'), 'deleting a repo drops its history with the cache')
  assert.ok(!clientSrc.includes('setQa([])'), 'focus changes no longer wipe the thread')
})

function renderSettings(module, t, over) {
  const inputs = { ttlDays: '7', pageMaxChars: '18000', askTimeoutMs: '90000', translateProvider: 'hosted', translateModel: 'auto', translateTimeoutMs: '60000', aiProvider: 'ai', aiModel: 'auto', aiTimeoutMs: '90000', ...(over.inputs || {}) }
  module.__components.SettingsModal({
    t,
    config: over.config || TR_CFG_OK,
    inputs,
    setInputs: () => {},
    saveConfig: async () => {},
    busy: {},
    meta: { dataDir: 'X', version: '0.6.0' },
    tr: over.tr,
    onClose: () => {},
    onCleanup: () => {},
  })
  return inputs
}

test('SettingsModal offers the AI processing mode picked from the /llm-models probe [LOCAL_EXCERPT_UI_ON]', { skip: !LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  renderSettings(module, fakeT(zh, 'zh'), { tr: AI_PROBE() })
  const selects = nodes.filter((n) => n.type === 'select')
  assert.equal(selects.length, 2, 'mode + model selects')
  const modeOpts = selects[0].kids.filter((n) => n && n.type === 'option')
  assert.deepEqual(modeOpts.map((n) => n.props.value), ['ai', 'deepl', 'off'], 'the probe drives the choices')
  assert.deepEqual(modeOpts.map((n) => n.kids.join('')), [zh['config.tr.ai'], zh['config.tr.deepl'], zh['config.tr.off']])
  const modelOpts = selects[1].kids.filter((n) => n && n.type === 'option')
  assert.deepEqual(modelOpts.map((n) => n.props.value), ['auto', 'deepseek/deepseek-flash'], 'host models are chosen as provider/model')
  assert.ok(nodes.some((n) => n.type === 'select' && n.props.value === 'ai'), 'current selection shows in the control')
  assert.ok(nodes.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.ok'].replace('{n}', '1')), 'probe result tells the user models were found')
  assert.ok(nodes.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.cache']), 'ai mode says the result is cached')
  assert.ok(nodes.some((n) => n.props.className === 'dw-sec-title' && n.kids.join('') === zh['config.tr']), 'the block is titled')
  assert.ok(nodes.some((n) => n.type === 'input' && n.props.type === 'number' && n.props.value === '90000'), 'ai timeout is the editable number in ai mode')
  assert.equal(nodes.some((n) => n.type === 'input' && n.props.type === 'number' && n.props.value === '60000'), false, 'the legacy translate timeout is hidden unless translate-only is chosen')
})

test('SettingsModal drives the translate timeout and DeepL note in translate-only mode [LOCAL_EXCERPT_UI_ON]', { skip: !LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  renderSettings(module, fakeT(zh, 'zh'), { tr: AI_PROBE(), inputs: { aiProvider: 'deepl' } })
  assert.equal(nodes.filter((n) => n.type === 'select').length, 1, 'translate-only needs no model picker')
  assert.ok(nodes.some((n) => n.type === 'input' && n.props.type === 'number' && n.props.value === '60000'), 'DeepL mode budgets translateTimeoutMs')
  assert.ok(nodes.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.deeplOff']), 'missing DeepL key is spelled out with the fix')
  const { React: R2, nodes: n2 } = collectReact()
  const m2 = bootModule(R2)
  renderSettings(m2, fakeT(zh, 'zh'), { tr: AI_PROBE({ deeplReady: true }), inputs: { aiProvider: 'deepl' } })
  assert.ok(n2.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.deeplOn']), 'a found key is confirmed')
  const { React: R3, nodes: n3 } = collectReact()
  const m3 = bootModule(R3)
  renderSettings(m3, fakeT(zh, 'zh'), { tr: AI_PROBE(), inputs: { aiProvider: 'off' } })
  assert.ok(n3.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.offNote']), 'off mode explains itself')
  assert.equal(n3.filter((n) => n.type === 'select').length, 1, 'off shows only the mode select')
  const { React: R4, nodes: n4 } = collectReact()
  const m4 = bootModule(R4)
  renderSettings(m4, fakeT(dictPair().en, 'en'), { tr: AI_PROBE(), inputs: { aiProvider: 'deepl' } })
  assert.ok(n4.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === dictPair().en['config.tr.enNote']), 'English UI notes that translate-only is a Chinese-UI feature')
})

test('SettingsModal explains a missing model instead of pretending it works [LOCAL_EXCERPT_UI_ON]', { skip: !LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  renderSettings(module, fakeT(zh, 'zh'), { tr: null })
  const selects = nodes.filter((n) => n.type === 'select')
  assert.equal(selects.length, 2, 'the model select stays visible so the panel never dead-ends')
  assert.deepEqual(selects[0].kids.filter((n) => n && n.type === 'option').map((n) => n.props.value), ['auto', 'hosted', 'deepl-free'], 'a 0.6 backend without ai* falls back to the legacy choices')
  assert.deepEqual(selects[1].kids.filter((n) => n && n.type === 'option').map((n) => n.props.value), ['auto'], 'no probe -> only the auto choice')
  assert.ok(nodes.some((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.none']), 'hosted mode without ctx.llm says so')
  assert.equal(nodes.filter((n) => n.props.className === 'dw-snote' && n.kids.join('') === zh['config.tr.offNote']).length, 0, 'the default mode is not off')
})

test('SettingsModal hides the 本地摘录加工 block while the feature is parked', { skip: LOCAL_EXCERPT_UI_ON }, () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  renderSettings(module, fakeT(zh, 'zh'), { tr: AI_PROBE() })
  assert.equal(nodes.filter((n) => n.type === 'select').length, 0, 'no processing-mode/model pickers on the page')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-sec-title' && n.kids.join('') === zh['config.tr']), 'no 本地摘录加工 section title')
  assert.ok(nodes.some((n) => n.props.className === 'dw-sfield'), 'the base config fields stay')
  assert.ok(clientSrc.includes("h('div', { className: 'dw-sec-title' }, t('config.tr'))"), 'the settings block itself is kept in the code')
})

test('briefLoadingKey matches the spinner text to the processing mode', () => {
  const { React } = collectReact()
  const { briefLoadingKey } = bootModule(React).__internals
  assert.equal(briefLoadingKey('official', 'ai'), 'brief.loading')
  assert.equal(briefLoadingKey('local', 'ai'), 'brief.loading.localAi')
  assert.equal(briefLoadingKey('local', undefined), 'brief.loading.localAi', 'no config yet still means the ai default')
  assert.equal(briefLoadingKey('local', 'hosted'), 'brief.loading.localAi', 'a 0.6 hosted translator still means a model call')
  assert.equal(briefLoadingKey('local', 'deepl'), 'brief.loading.localTr')
  assert.equal(briefLoadingKey('local', 'deepl-free'), 'brief.loading.localTr')
  assert.equal(briefLoadingKey('local', 'off'), 'brief.loading.local')
})

test('BriefCard names the translator behind a Chinese local excerpt', () => {
  const { React, nodes } = collectReact()
  const module = bootModule(React)
  const zh = dictPair().zh
  module.__components.BriefCard({
    t: (k) => zh[k] || k,
    brief: { repo: 'acme/widgets', conclusion: 'Ky 是极简 HTTP 客户端。', sections: [] },
    source: 'local-zh', note: null, provider: 'deepseek/deepseek-flash', onExit: () => {},
  })
  const src = nodes.find((n) => n.props.className === 'dw-brief-src')
  assert.ok(src, 'source line rendered')
  assert.equal(src.kids.join(''), zh['brief.src.local-zh'] + ' \u00b7 deepseek/deepseek-flash')
  const { React: R2, nodes: n2 } = collectReact()
  const m2 = bootModule(R2)
  m2.__components.BriefCard({ t: (k) => zh[k] || k, brief: { repo: 'a/b', conclusion: 'C', sections: [] }, source: 'local', note: null, provider: null, onExit: () => {} })
  const line = n2.find((n) => n.props.className === 'dw-brief-src')
  assert.equal(line.kids.join(''), zh['brief.src.local'], 'no translator -> no trailing separator')
})

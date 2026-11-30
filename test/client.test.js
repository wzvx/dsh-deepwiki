import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import vm from 'node:vm'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientSrc = readFileSync(path.join(here, '..', 'client.js'), 'utf8')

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
  assert.match(clientSrc, /\.dw-home-col > \.dw-qa \{[^}]*margin-bottom:auto/, 'qa thread takes the bottom auto margin when visible')
  // While an answer thread is on screen the recent list must be hidden (same
  // ternary chain), and clicking 清空问答 (setQa([])) brings it back.
  assert.match(clientSrc, /focus && qa\.length\s*\?\s*h\('div', \{ className: 'dw-qa'[\s\S]{0,400}?: repos !== null && repos\.length === 0/, 'recent group and qa thread are mutually exclusive branches')
  assert.doesNotMatch(clientSrc, /className: 'dw-list dw-list-skel'/, 'skeleton list is a plain dw-list (base bottom-auto applies)')
  assert.ok(!nodes.some((n) => n.props.className === 'dw-foot'), 'footer not on main screen')
  assert.ok(!nodes.some((n) => n.type === 'img' && String(n.props.src).includes('wzvx.png')), 'no avatar on main screen')
})

function bootModule(React) {
  let module = null
  const sandbox = makeSandbox()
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

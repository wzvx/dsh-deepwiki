// test/plugin.test.js — plugin entry wiring (Task 9).
// Fake ctx only collects registrations; config points dataDir/skillsDir at
// throwaway temp dirs so NOTHING here touches the real ~/.dsh. The skill sync
// runs detached inside apply(); tests poll up to ~200ms for its effect instead
// of relying on an exported test hook.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function makeTmp(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dsh-deepwiki-t9-${name}-`));
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fakeCtx() {
  const reg = [];
  const logs = [];
  // logger.info mirrors the Cordis built-in; plain object tolerates any read,
  // so undeclared-surface regressions stay invisible here — the hostile-Proxy
  // test is what pins that class.
  return {
    reg,
    logs,
    ctx: { tools: { register: (t) => reg.push(t) }, logger: { info: (m) => logs.push(m) } },
  };
}

test('inject declares tools + webServer (phase 2 panel)', async () => {
  const m = await import('../index.js');
  assert.deepEqual(m.inject, ['tools', 'webServer']);
});

// Real Cordis ctx is a Proxy: reading ANY property outside inject throws
// `cannot get property "<p>" without inject` — including 'log' (no such
// service; declaring it parks activation in "pending") and 'logger' before
// its getter. Optional chaining does not survive the throwing trap. apply()
// must activate cleanly under this hostile ctx and still register all four
// tools. Pins both live failure modes at once.
test('apply survives hostile ctx where every non-injected prop read throws', async () => {
  const m = await import('../index.js');
  const reg = [];
  const target = { tools: { register: (t) => reg.push(t) } };
  const hostileCtx = new Proxy(target, {
    get(obj, prop) {
      if (prop === 'tools') return obj.tools;
      throw new Error(`cannot get property "${String(prop)}" without inject`);
    },
  });
  const skillsDir = makeTmp('strict-skills');
  assert.doesNotThrow(() => m.apply(hostileCtx, { dataDir: makeTmp('strict-data'), skillsDir }));
  assert.equal(reg.length, 4);
});

// Friendly host ctx (house pattern: ctx.logger.info via optional chaining):
// ready line and skill-sync result line must land in logs.
test('ready line and skill sync result log through ctx.logger.info', async () => {
  const m = await import('../index.js');
  const logs = [];
  const ctx = { tools: { register: () => {} }, logger: { info: (msg) => logs.push(msg) } };
  const skillsDir = makeTmp('logger-skills');
  m.apply(ctx, { dataDir: makeTmp('logger-data'), skillsDir });
  assert.ok(logs.some((l) => l.startsWith('dsh-deepwiki ready')), `no ready line in ${JSON.stringify(logs)}`);
  const deadline = Date.now() + 200; // sync result is detached; poll
  while (!logs.some((l) => l.includes('skill deepwiki-brief')) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(
    logs.some((l) => /^dsh-deepwiki: skill deepwiki-brief \S+/.test(l)),
    `no skill-sync result line in ${JSON.stringify(logs)}`,
  );
});

// Screenshot-verified live failure (2026-11-24): toggling the plugin off/on
// re-ran apply(), but the previous activation's ctx.tools.register() disposals
// were never wired into any cleanup, so the global tool registry still held
// deepwiki_fetch and re-registration threw "tool ... is already registered" —
// the entry parked as 'did not activate', panel and route dead. one-pack keeps
// the dispose returned by register inside ctx.effect; pin the same lifecycle.
test('toggle off/on re-registers tools without duplicate-registration error', async () => {
  const m = await import('../index.js');
  const registry = new Map();
  const cleanups = [];
  const ctx = {
    tools: {
      register: (t) => {
        if (registry.has(t.name)) throw new Error('tool "' + t.name + '" is already registered');
        registry.set(t.name, t);
        return () => registry.delete(t.name);
      },
    },
    effect: (fn) => {
      const c = fn();
      if (typeof c === 'function') cleanups.push(c);
      return c;
    },
    logger: { info: () => {} },
  };
  const cfg = { dataDir: makeTmp('toggle-data'), skillsDir: makeTmp('toggle-skills') };
  m.apply(ctx, cfg);
  assert.equal(registry.size, 4, 'first activation registers all four tools');
  // Fiber dispose (toggle OFF): every collected effect cleanup must run.
  for (const c of cleanups) c();
  cleanups.length = 0;
  // Toggle ON: re-activation against the still-live global registry.
  m.apply(ctx, cfg);
  assert.equal(registry.size, 4, 're-activation must not collide with leaked registrations');
});

test('apply registers the four deepwiki tools in order with sane defs', async () => {
  const m = await import('../index.js');
  const { ctx, reg } = fakeCtx();
  const cfg = { dataDir: makeTmp('data'), skillsDir: makeTmp('skills') };
  m.apply(ctx, cfg);

  assert.deepEqual(
    reg.map((t) => t.name),
    ['deepwiki_fetch', 'deepwiki_page', 'deepwiki_search', 'deepwiki_ask'],
  );
  for (const def of reg) {
    assert.equal(typeof def.description, 'string');
    assert.ok(def.description.length > 80, `${def.name}: description too short (${def.description.length})`);
    assert.equal(def.parameters.type, 'object');
    assert.equal(typeof def.execute, 'function');
  }
});

test('apply tolerates undefined/null config and still registers (never throws)', async () => {
  const m = await import('../index.js');
  for (const cfg of [undefined, null]) {
    const { ctx, reg } = fakeCtx();
    assert.doesNotThrow(() => m.apply(ctx, cfg));
    assert.equal(reg.length, 4);
  }
  // The default skillsDir is the real ~/.dsh/skills; give the detached sync a
  // moment to settle so its timers don't outlive the test.
  await new Promise((r) => setTimeout(r, 50));
});

test('startup log line reports resolved data dir and ttl', async () => {
  const m = await import('../index.js');
  const { ctx, logs, reg } = fakeCtx();
  const dataDir = makeTmp('data2');
  m.apply(ctx, { dataDir, skillsDir: makeTmp('skills2'), ttlDays: 3 });
  assert.equal(reg.length, 4);
  const ready = logs.find((l) => typeof l === 'string' && l.startsWith('dsh-deepwiki ready'));
  assert.ok(ready, `no ready log in ${JSON.stringify(logs)}`);
  assert.match(ready, /^dsh-deepwiki ready \(data=.+, ttl=3d\)$/);
  assert.ok(ready.includes(dataDir), 'ready line must carry the configured dataDir');
});

test('syncSkill installs SKILL.md under skillsDir/deepwiki-brief with the managed marker', async () => {
  const m = await import('../index.js');
  const { ctx } = fakeCtx();
  const skillsDir = makeTmp('skills3');
  m.apply(ctx, { dataDir: makeTmp('data3'), skillsDir });

  const dstFile = path.join(skillsDir, 'deepwiki-brief', 'SKILL.md');
  const deadline = Date.now() + 200; // sync is detached; poll, do not sleep blindly
  for (;;) {
    if (fs.existsSync(dstFile)) break;
    if (Date.now() >= deadline) assert.fail(`skill not installed within 200ms at ${dstFile}`);
    await new Promise((r) => setTimeout(r, 10));
  }
  const text = fs.readFileSync(dstFile, 'utf8');
  assert.ok(text.includes(`<!-- dsh-deepwiki-managed:${PKG.version} -->`), 'managed marker missing');

  // follow-up log naming the result ('installed' on a fresh tmp dir)
  const logs = [];
  const c2 = { tools: { register: () => {} }, logger: { info: (x) => logs.push(x) } };
  const skillsDir2 = makeTmp('skills4');
  m.apply(c2, { dataDir: makeTmp('data4'), skillsDir: skillsDir2 });
  const sdeadline = Date.now() + 200;
  while (!logs.some((l) => l.includes('skill deepwiki-brief')) && Date.now() < sdeadline) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(
    logs.some((l) => /^dsh-deepwiki: skill deepwiki-brief \S+/.test(l)),
    `no skill-sync result log in ${JSON.stringify(logs)}`,
  );
});

test('second apply on a fresh fake ctx registers again (per-activation lifecycle)', async () => {
  const m = await import('../index.js');
  const a = fakeCtx();
  const b = fakeCtx();
  const cfg = { dataDir: makeTmp('data5'), skillsDir: makeTmp('skills5') };
  m.apply(a.ctx, cfg);
  m.apply(b.ctx, cfg);
  assert.equal(a.reg.length, 4);
  assert.equal(b.reg.length, 4); // harness dedups per activation; documented here
});

test('srcFile resolves repo-relative via import.meta.url (bundle move survives)', async () => {
  // index.js sits next to package.json in the bundle; skill/SKILL.md must be
  // reachable through new URL('./skill/SKILL.md', import.meta.url).
  const idxDir = path.dirname(fileURLToPath(import.meta.url)).replace(/[\\/]test$/, '');
  const viaUrl = fileURLToPath(new URL('./skill/SKILL.md', `file:///${idxDir.replace(/\\/g, '/')}/index.js`));
  assert.ok(fs.existsSync(viaUrl), `${viaUrl} should exist`);
});

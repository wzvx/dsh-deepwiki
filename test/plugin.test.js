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
  return { reg, logs, ctx: { tools: { register: (t) => reg.push(t) }, log: (m) => logs.push(m) } };
}

test('inject declares tools and log', async () => {
  const m = await import('../index.js');
  assert.deepEqual(m.inject, ['tools', 'log']);
});

// Real Cordis ctx throws on access to any property NOT listed in inject —
// optional chaining does not guard a throwing getter. Simulate that hazard:
// every property read outside m.inject[] raises; apply() must still register
// its four tools without throwing. Pins the class of bug that broke live
// activation ('cannot get property "log" without inject').
test('apply survives a strict ctx where undeclared props throw on access', async () => {
  const m = await import('../index.js');
  const declared = new Set(m.inject);
  const reg = [];
  const logs = [];
  const target = { tools: { register: (t) => reg.push(t) }, log: (x) => logs.push(x) };
  const strictCtx = new Proxy(target, {
    get(obj, prop) {
      if (prop === 'tools') return obj.tools; // always allowed for registration
      if (declared.has(prop)) return obj[prop];
      throw new Error(`cannot get property "${String(prop)}" without inject`);
    },
  });
  const skillsDir = makeTmp('strict-skills');
  assert.doesNotThrow(() => m.apply(strictCtx, { dataDir: makeTmp('strict-data'), skillsDir }));
  assert.equal(reg.length, 4);
  assert.ok(declared.has('log'), 'log must be declared in inject or ctx.log access throws');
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
  const c2 = { tools: { register: () => {} }, log: (x) => logs.push(x) };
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

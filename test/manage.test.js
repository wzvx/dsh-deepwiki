// test/manage.test.js — lib/manage.js: cached-repo inventory for the panel
// (phase 2). Pure fs, offline: fixtures are built under os.tmpdir(). Guards
// pinned here: tmp/dot/file skip, corrupt tolerance, repo-field-over-dirname
// trust, double delete guard (grammar + inside-cacheRoot), cleanup modes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { listRepos, deleteRepo, cleanupRepos, dirBytes, ManageError } from '../lib/manage.js';

const DAY_MS = 86400000;
const NOW = Date.parse('2026-01-20T00:00:00.000Z');
const now = () => NOW;

function makeRoot(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dw-mgmt-${name}-`));
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeRepo(root, dirName, indexObj, { pages = 1, junk = false } = {}) {
  const dir = path.join(root, dirName);
  fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(indexObj));
  fs.writeFileSync(path.join(dir, 'structure.txt'), 'structure body');
  for (let i = 1; i <= pages; i++) {
    fs.writeFileSync(path.join(dir, 'pages', `0${i}-p.md`), 'x'.repeat(100 * i));
  }
  if (junk) fs.writeFileSync(path.join(dir, 'stray.bin'), Buffer.alloc(7));
}

const idx = (repo, fetchedAt, pageCount = 3, extra = {}) => ({
  repo,
  fetchedAt,
  pageCount,
  totalChars: 1234,
  splitFailed: false,
  pages: Array.from({ length: pageCount }, (_, i) => ({ n: i + 1, title: `P${i + 1}`, file: `pages/0${i + 1}-p.md`, chars: 10 })),
  ...extra,
});

test('listRepos: missing root → []', async () => {
  const rows = await listRepos(path.join(makeRoot('missing'), 'nope'), { ttlDays: 7, now });
  assert.deepEqual(rows, []);
});

test('listRepos: fresh/expired/corrupt rows, tmp + files + dot-dirs skipped', async () => {
  const root = makeRoot('mixed');
  writeRepo(root, 'acme__widgets', idx('acme/widgets', new Date(NOW - 2 * DAY_MS).toISOString()));
  writeRepo(root, 'old__repo', idx('old/repo', new Date(NOW - 10 * DAY_MS).toISOString()));
  fs.mkdirSync(path.join(root, 'bad__index'), { recursive: true });
  fs.writeFileSync(path.join(root, 'bad__index', 'index.json'), '{oops');
  fs.mkdirSync(path.join(root, 'ghost__repo', 'pages'), { recursive: true }); // no index at all
  fs.mkdirSync(path.join(root, 'acme__widgets.tmp-123-456'));
  fs.writeFileSync(path.join(root, 'loose.txt'), 'x');
  fs.mkdirSync(path.join(root, '.hidden'), { recursive: true });

  const rows = await listRepos(root, { ttlDays: 7, now });
  const byRepo = Object.fromEntries(rows.map((r) => [r.repo, r]));

  assert.deepEqual(
    Object.keys(byRepo).sort(),
    ['acme/widgets', 'bad/index', 'ghost/repo', 'old/repo'].sort(),
    'tmp dirs, loose files and dot dirs must not produce rows',
  );
  assert.equal(byRepo['acme/widgets'].corrupt, false);
  assert.equal(byRepo['acme/widgets'].fresh, true);
  assert.equal(byRepo['acme/widgets'].ageDays, 2);
  assert.equal(byRepo['acme/widgets'].pageCount, 3);
  assert.equal(byRepo['acme/widgets'].totalChars, 1234);
  // Regression: listRepos once called walkDir(dir) with no maxEntries, so the
  // loop guard `seen < undefined` was false at once and every row showed 0 B.
  assert.ok(byRepo['acme/widgets'].bytes > 0, 'row bytes must be the real dir size, never 0');
  assert.equal(byRepo['acme/widgets'].bytes, await dirBytes(path.join(root, 'acme__widgets')));
  assert.equal(byRepo['old/repo'].fresh, false, '10d old with ttl 7 must be stale');
  for (const r of [byRepo['bad/index'], byRepo['ghost/repo']]) {
    assert.equal(r.corrupt, true);
    assert.equal(r.fresh, false);
    assert.equal(r.fetchedAt, null);
    assert.equal(r.pageCount, 0);
  }
});

test('listRepos: exactly ttlDays old is NOT fresh (strict <)', async () => {
  const root = makeRoot('edge');
  writeRepo(root, 'x__y', idx('x/y', new Date(NOW - 7 * DAY_MS).toISOString()));
  const [row] = await listRepos(root, { ttlDays: 7, now });
  assert.equal(row.fresh, false);
});

test('listRepos: trusts index.repo over the dirname guess; sorted newest first', async () => {
  const root = makeRoot('trust');
  // dir 'a__b__c': naive guess would be 'a/b__c'; the index says 'a__b/c'
  writeRepo(root, 'a__b__c', idx('a__b/c', new Date(NOW - DAY_MS).toISOString()));
  writeRepo(root, 'z__z', idx('z/z', new Date(NOW - 3 * DAY_MS).toISOString()));
  const rows = await listRepos(root, { ttlDays: 7, now });
  assert.deepEqual(rows.map((r) => r.repo), ['a__b/c', 'z/z']);
  assert.equal(rows[0].dir, 'a__b__c');
});

test('listRepos: index.repo not matching its own dirname is corrupt (planted file)', async () => {
  const root = makeRoot('plant');
  writeRepo(root, 'evil__x', idx('other/place', new Date(NOW).toISOString()));
  const rows = await listRepos(root, { ttlDays: 7, now });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].corrupt, true);
  assert.equal(rows[0].repo, 'evil/x'); // display guess from dirname
});

test('deleteRepo: removes dir; missing → NO_CACHE; grammar violations → BAD_REPO', async () => {
  const root = makeRoot('del');
  writeRepo(root, 'acme__widgets', idx('acme/widgets', new Date(NOW).toISOString()));
  const ok = await deleteRepo(root, 'acme/widgets');
  assert.deepEqual(ok, { repo: 'acme/widgets' });
  assert.equal(fs.existsSync(path.join(root, 'acme__widgets')), false);

  await assert.rejects(() => deleteRepo(root, 'acme/widgets'), (e) => e instanceof ManageError && e.code === 'NO_CACHE');
  for (const bad of ['../evil', 'a/b/c', '', '..', 'acme/widgets\n', '.hidden/x', 'a/../../b', null, 42]) {
    await assert.rejects(
      () => deleteRepo(root, bad),
      (e) => e instanceof ManageError && e.code === 'BAD_REPO',
      `must reject ${JSON.stringify(bad)}`,
    );
  }
});

test('dirBytes: sums nested files; missing → 0', async () => {
  const root = makeRoot('bytes');
  writeRepo(root, 'r__r', idx('r/r', new Date(NOW).toISOString()), { pages: 3, junk: true });
  const total = await dirBytes(path.join(root, 'r__r'));
  const expect =
    fs.statSync(path.join(root, 'r__r', 'structure.txt')).size +
    fs.statSync(path.join(root, 'r__r', 'index.json')).size +
    600 +
    7;
  assert.equal(total, expect);
  assert.equal(await dirBytes(path.join(root, 'nope')), 0);
});

test('cleanupRepos: expired keeps fresh; all removes everything + tmp leftovers', async () => {
  const root = makeRoot('clean');
  writeRepo(root, 'new__repo', idx('new/repo', new Date(NOW - DAY_MS).toISOString()));
  writeRepo(root, 'old__repo', idx('old/repo', new Date(NOW - 30 * DAY_MS).toISOString()));
  writeRepo(root, 'bad__one', idx('bad/one', 'not-a-date')); // corrupt → not fresh
  fs.mkdirSync(path.join(root, 'new__repo.tmp-9-9'));

  await assert.rejects(
    () => cleanupRepos(root, { mode: 'bogus', ttlDays: 7, now }),
    (e) => e instanceof ManageError && e.code === 'BAD_MODE',
  );

  const exp = await cleanupRepos(root, { mode: 'expired', ttlDays: 7, now });
  assert.deepEqual(exp.removed.sort(), ['bad/one', 'old/repo']);
  assert.equal(exp.kept, 1);
  assert.ok(fs.existsSync(path.join(root, 'new__repo')), 'fresh row survives');
  assert.ok(fs.existsSync(path.join(root, 'new__repo.tmp-9-9')), 'expired sweep keeps tmp dirs');

  const all = await cleanupRepos(root, { mode: 'all', ttlDays: 7, now });
  assert.deepEqual(all.removed, ['new/repo', 'new__repo.tmp-9-9']);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('cleanupRepos on missing root is a no-op', async () => {
  const root = path.join(makeRoot('nocache'), 'absent');
  assert.deepEqual(await cleanupRepos(root, { mode: 'all' }), { removed: [], kept: 0 });
});

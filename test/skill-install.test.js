// test/skill-install.test.js — syncSkill (lib/skill-install.js): managed
// self-install of skill/SKILL.md into a user skills root. Pure fs logic;
// index.js resolves srcFile/dstDir at runtime. dstDir points at fs.mkdtemp here.
// Cases mandated by task-7-brief Step 1 plus the controller rulings:
// fresh install, version bump → updated, foreign file → skipped-foreign and
// untouched, missing src → failed:<msg> without throwing, re-sync of our own
// installed file must NOT be misclassified as foreign (marker is the LAST line;
// ownership is a contains-check over the whole dst text).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { syncSkill } from '../lib/skill-install.js';

const MARKER = (v) => `<!-- dsh-deepwiki-managed:${v} -->`;

const SRC_TEXT = [
  '---',
  'name: deepwiki-brief',
  'description: test fixture skill.',
  '---',
  '',
  '# Body',
  '',
  'Some instructions.',
  '',
  MARKER('0.1.0'),
  '',
].join('\n');

async function mkTmp() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dsh-skill-install-'));
}

/** Write a src file with the given marker version; returns its path. */
async function makeSrc(dir, version = '0.1.0') {
  const p = path.join(dir, 'src-SKILL.md');
  await fs.writeFile(p, SRC_TEXT.replace(MARKER('0.1.0'), MARKER(version)), 'utf8');
  return p;
}

const DST_FILE = (dstDir) => path.join(dstDir, 'deepwiki-brief', 'SKILL.md');

// ---------------------------------------------------------------------------

test('fresh install: dst missing → copy, "installed", dst ends with marker line', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = await makeSrc(tmp);
    const dstDir = path.join(tmp, 'skills-root'); // does not exist yet
    const logs = [];
    const res = await syncSkill({ srcFile, dstDir, version: '0.1.0', log: (m) => logs.push(m) });
    assert.equal(res, 'installed');
    const dstText = await fs.readFile(DST_FILE(dstDir), 'utf8');
    assert.equal(dstText, SRC_TEXT); // content equals src byte-for-byte
    const lines = dstText.replace(/\r\n/g, '\n').split('\n');
    const lastNonEmpty = lines.filter((l) => l.trim() !== '').at(-1);
    assert.equal(lastNonEmpty, MARKER('0.1.0')); // installed dst ends with the marker line
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('re-sync identical src after install → "updated" (never "skipped-foreign")', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = await makeSrc(tmp);
    const dstDir = path.join(tmp, 'skills-root');
    assert.equal(await syncSkill({ srcFile, dstDir, version: '0.1.0' }), 'installed');
    // Byte-identical second sync: brief says rewrite is harmless → 'updated'.
    // Regression pin for the controller correction: a first-line ownership
    // check would misclassify our own freshly installed file as foreign here.
    assert.equal(await syncSkill({ srcFile, dstDir, version: '0.1.0' }), 'updated');
    assert.equal(await fs.readFile(DST_FILE(dstDir), 'utf8'), SRC_TEXT);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('version bump in src → "updated", dst rewritten with new marker', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = await makeSrc(tmp, '0.1.0');
    const dstDir = path.join(tmp, 'skills-root');
    assert.equal(await syncSkill({ srcFile, dstDir, version: '0.1.0' }), 'installed');

    // Simulate a plugin release: rewrite the marker version inside a copied src.
    const bumped = path.join(tmp, 'src-SKILL-bumped.md');
    await fs.writeFile(bumped, SRC_TEXT.replace(MARKER('0.1.0'), MARKER('0.2.0')), 'utf8');
    const res = await syncSkill({ srcFile: bumped, dstDir, version: '0.2.0' });
    assert.equal(res, 'updated');
    const dstText = await fs.readFile(DST_FILE(dstDir), 'utf8');
    assert.equal(dstText, SRC_TEXT.replace(MARKER('0.1.0'), MARKER('0.2.0')));
    assert.ok(dstText.includes(MARKER('0.2.0')));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('foreign dst (no managed marker anywhere) → "skipped-foreign", file untouched, logged once', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = await makeSrc(tmp);
    const dstDir = path.join(tmp, 'skills-root');
    const dir = path.join(dstDir, 'deepwiki-brief');
    await fs.mkdir(dir, { recursive: true });
    const foreign = '# My hand-written skill\n\nNot managed by anyone.\n';
    const dstFile = path.join(dir, 'SKILL.md');
    await fs.writeFile(dstFile, foreign, 'utf8');

    const logs = [];
    const res = await syncSkill({ srcFile, dstDir, version: '0.1.0', log: (m) => logs.push(m) });
    assert.equal(res, 'skipped-foreign');
    assert.equal(await fs.readFile(dstFile, 'utf8'), foreign); // Review Focus 4: untouched
    assert.equal(logs.length, 1);
    assert.match(logs[0], /opt (this skill )?back into management|remove the marker/i); // opt-out hint
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('dst containing our marker with ANY version counts as ours (not foreign)', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = await makeSrc(tmp, '0.3.0');
    const dstDir = path.join(tmp, 'skills-root');
    const dir = path.join(dstDir, 'deepwiki-brief');
    await fs.mkdir(dir, { recursive: true });
    // Old managed file whose body also differs from src.
    await fs.writeFile(path.join(dir, 'SKILL.md'), SRC_TEXT.replace('# Body', '# Old body'), 'utf8');
    const res = await syncSkill({ srcFile, dstDir, version: '0.3.0' });
    assert.equal(res, 'updated');
    assert.equal(await fs.readFile(path.join(dir, 'SKILL.md'), 'utf8'), SRC_TEXT.replace(MARKER('0.1.0'), MARKER('0.3.0')));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('missing srcFile → "failed:<msg>", never throws', async () => {
  const tmp = await mkTmp();
  try {
    const res = await syncSkill({
      srcFile: path.join(tmp, 'does-not-exist.md'),
      dstDir: path.join(tmp, 'skills-root'),
      version: '0.1.0',
    });
    assert.match(res, /^failed:/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('skill name comes from frontmatter name:, dst dir follows it', async () => {
  const tmp = await mkTmp();
  try {
    const srcFile = path.join(tmp, 'src-other.md');
    await fs.writeFile(
      srcFile,
      SRC_TEXT.replace('name: deepwiki-brief', 'name: other-skill'),
      'utf8',
    );
    const dstDir = path.join(tmp, 'skills-root');
    assert.equal(await syncSkill({ srcFile, dstDir, version: '0.1.0' }), 'installed');
    await fs.access(path.join(dstDir, 'other-skill', 'SKILL.md'));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

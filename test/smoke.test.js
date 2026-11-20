import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('scaffold: package.json parses and carries the bundle name', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(pkg.name, 'dsh-deepwiki');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
});

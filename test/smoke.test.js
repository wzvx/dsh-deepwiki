import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('scaffold: package.json parses and carries the bundle name', () => {
  assert.equal(
    JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).name,
    'dsh-deepwiki'
  );
});

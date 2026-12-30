// What the hosting lets out (.assetsignore): the site and nothing of the kitchen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const GUIDE = 'ІНСТРУКЦІЯ-ДЛЯ-КАТЕРИНИ.md';
const git = (...a) => execFileSync('git', ['ls-files', '-z', '-c', ...a], { encoding: 'utf8' }).split('\0').filter((f) => f && fs.existsSync(f));
const inner = git('-i', '-X', '.assetsignore'), open = git().filter((f) => !inner.includes(f));

test('the hosting', async (t) => {
  await t.test('publishes no internal file', () => {
    assert.deepEqual(open.filter((f) => /(^|\/)[._]|\.(md|mjs|ya?ml|jsonc|py)$|^CNAME$/.test(f)), [GUIDE]);
  });
  await t.test('keeps back no file of the site', () => {
    assert.deepEqual(inner.filter((f) => !/^\.|^_|\.md$|^CNAME$|^wrangler\.jsonc$/.test(f)), [], 'a new file: name it in .assetsignore');
  });
  await t.test('has a page behind every address of _redirects', () => {
    const lines = fs.readFileSync('_redirects', 'utf8').trim().split('\n').map((l) => l.split(/\s+/));
    for (const [, to] of lines) assert.ok(open.includes(to.slice(1)), to);
  });
});

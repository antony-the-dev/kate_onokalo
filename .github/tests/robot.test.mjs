// The generator (work-previews.mjs) on a make-believe base: what it writes, and that a bad answer of the base spoils nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { start, id } from './base.mjs';

// every file the robot may write, by its contents
const state = (base) => {
  const out = {};
  for (const f of ['index.html', 'sitemap.xml', ...['w', 'en/w'].flatMap((d) => fs.readdirSync(path.join(base.dir, d)).map((n) => d + '/' + n))]) out[f] = crypto.createHash('sha1').update(fs.readFileSync(path.join(base.dir, f))).digest('hex');
  return out;
};
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => a[f] !== b[f]);

test('the robot', async (t) => {
  const base = await start();
  t.after(() => base.stop());

  await t.test('writes a page for every visible painting in both languages, and nothing the second time', async () => {
    const shown = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
    for (const d of ['w', 'en/w']) assert.deepEqual(fs.readdirSync(path.join(base.dir, d)).filter((f) => f.endsWith('.html')).sort(), shown.map((x) => x + '.html'));
    assert.deepEqual(base.snapshot().items.map((i) => i.id).filter((x) => x === id(10)), [], 'a hidden work is not in the snapshot');
    const before = state(base), r = await base.robot();
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(changed(before, state(base)), []);
  });

  await t.test('says «sold» and «reserved» on the page and to Google', () => {
    assert.match(base.read(`w/${id(4)}.html`), /schema\.org\/SoldOut/);
    assert.match(base.read(`w/${id(5)}.html`), /schema\.org\/Reserved/);
    const feed = base.read('w/products.xml');
    assert.ok(!feed.includes(`<g:id>${id(4)}`), 'a sold work is not in the feed');
    assert.ok(feed.includes(`<g:id>${id(1)}`));
  });

  await t.test('lets no text of the base become markup', () => {
    for (const f of [`w/${id(8)}.html`, `en/w/${id(8)}.html`]) {
      const html = base.read(f);
      assert.ok(!/<b>теги|<img src=x/.test(html), f);
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.equal(JSON.parse(m[1])['@graph'][0].name, '"Лапки" & <b>теги</b> </script> {{ x }}');
    }
    assert.ok(!/\{\{ (x|hacked) \}\}/.test(base.read('index.html').split('<!-- ko:catalog -->')[1].split('<!-- /ko:catalog -->')[0]), 'no template braces in the list of works');
  });

  // half an answer must never reach the site: a sold painting would be for sale again, the pages would be gone
  const good = JSON.parse(JSON.stringify(base.db));
  const bad = {
    'the paintings do not come': () => { base.broken = (q) => /rest\/v1\/items/.test(q.url); },
    'the settings do not come': () => { base.broken = (q) => /rest\/v1\/settings/.test(q.url); },
    'the halls do not come': () => { base.broken = (q) => /rest\/v1\/halls/.test(q.url); },
    'the base says there are no works': () => { base.db.items = []; },
    'most of the works are gone': () => { base.db.items = base.db.items.slice(0, 2); },
    'the base says there are no settings': () => { base.db.settings = []; },
    'the base says there are no halls': () => { base.db.halls = []; }
  };
  for (const [what, spoil] of Object.entries(bad)) {
    await t.test('stops and writes nothing when ' + what, async () => {
      const before = state(base);
      spoil();
      const r = await base.robot({ RETRY_MS: '10' });
      base.broken = null; base.db = JSON.parse(JSON.stringify(good));
      assert.deepEqual(changed(before, state(base)), []);
      assert.notEqual(r.code, 0, 'the run must be red, so that GitHub writes a letter');
    });
  }

  await t.test('gets over a short break of the base by itself', async () => {
    let n = 0;
    base.broken = (q) => /rest\/v1\/settings/.test(q.url) && ++n === 1;
    const before = state(base), r = await base.robot({ RETRY_MS: '10' });
    base.broken = null;
    assert.equal(r.code, 0, r.out);
    assert.equal(n, 2);
    assert.deepEqual(changed(before, state(base)), []);
  });

  await t.test('takes a big change when a person says so', async () => {
    base.db.items = base.db.items.filter((i) => i.cat !== 'paintings' || i.id === id(1));
    const r = await base.robot({ FORCE: 'true' });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(fs.readdirSync(path.join(base.dir, 'w')).filter((f) => f.endsWith('.html')), [id(1) + '.html']);
    base.db = JSON.parse(JSON.stringify(good));
    assert.equal((await base.robot()).code, 0, 'growing back needs no permission');
  });
});

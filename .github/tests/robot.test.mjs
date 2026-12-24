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
  for (const f of ['index.html', 'sitemap.xml', ...['w', 'en/w', 'z', 'en/z'].flatMap((d) => fs.readdirSync(path.join(base.dir, d)).map((n) => d + '/' + n))]) out[f] = crypto.createHash('sha1').update(fs.readFileSync(path.join(base.dir, f))).digest('hex');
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

  await t.test('writes a page for every hall with its visible paintings, and leads to it', () => {
    for (const d of ['z', 'en/z']) assert.deepEqual(fs.readdirSync(path.join(base.dir, d)).sort(), ['inshi-roboty.html', 'misto.html', 'more.html']);
    const works = (html) => [...html.matchAll(/href="\.\.\/w\/([^"]+)\.html"/g)].map((m) => m[1]);
    const ua = base.read('z/more.html'), en = base.read('en/z/more.html');
    assert.deepEqual(works(ua), [1, 2, 3, 4, 5, 6].map(id), 'in the artist\'s order, without the hidden one');
    assert.deepEqual(works(en), works(ua));
    for (const w of ['<h1>Море</h1>', '>Зала I<', '>6 картин · від 1\u00a0200 ₴<', '>Про море<', '>Продано<', 'href="../#hall-more"', 'href="misto.html"', `/w/${id(1)}.jpg?v=`]) assert.ok(ua.includes(w), w);
    for (const w of ['<h1>The Sea</h1>', '>Hall I<', '>6 paintings · from 1\u00a0200 ₴<', '>About the sea<', '>Sold<', 'href="../../?lang=en#hall-more"', 'href="../../z/more.html"']) assert.ok(en.includes(w), w);
    const list = JSON.parse(ua.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'][0].mainEntity;
    assert.deepEqual([list.numberOfItems, list.itemListElement[5].url.split('/').slice(-2).join('/')], [6, `w/${id(6)}.html`]);
    assert.ok(base.read('z/misto.html').includes('із зали «Місто»'), 'a hall without the artist\'s words has a neutral text');
    assert.ok(!base.read('z/inshi-roboty.html').includes('aria-current'), 'works without a hall are not a hall');
    assert.ok(base.read(`w/${id(1)}.html`).includes('<a href="../z/more.html">Море</a>'), 'the page of a painting');
    assert.ok(base.read(`en/w/${id(1)}.html`).includes('<a href="../z/more.html">The Sea</a>'));
    assert.ok(base.read('index.html').includes('<b><a href="z/more.html">Море</a></b>'), 'the list of all works');
    const map = base.read('sitemap.xml');
    for (const f of ['z/more.html', 'en/z/more.html', 'z/inshi-roboty.html']) assert.ok(map.includes(`/${f}</loc>`), f);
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

  await t.test('gives a renamed hall a new page, takes the old one away and lets no word of the hall become markup', async () => {
    const was = JSON.parse(JSON.stringify(base.db)), name = 'Гори & <b>ліс</b> {{ x }}';
    base.db.items.forEach((i) => { if (i.hall === 'Місто') i.hall = name; });
    Object.assign(base.db.halls[1], { name, note: '<img src=x onerror="window.hacked=1"> {{ hacked }} ' + 'картина '.repeat(30).trim() });
    assert.equal((await base.robot()).code, 0);
    for (const d of ['z', 'en/z']) assert.deepEqual(fs.readdirSync(path.join(base.dir, d)).sort(), ['hory-b-lis-b-x.html', 'inshi-roboty.html', 'more.html']);
    for (const f of ['z/hory-b-lis-b-x.html', 'en/z/hory-b-lis-b-x.html', 'z/more.html']) {
      const html = base.read(f);
      assert.ok(!/<b>ліс|<b>теги|<img src=x/.test(html), f);
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
    }
    assert.ok(base.read('z/hory-b-lis-b-x.html').includes('&lt;img src=x onerror=&quot;window.hacked=1&quot;&gt; {{ hacked }} картина'));
    assert.match(base.read('z/hory-b-lis-b-x.html'), /<meta name="description" content="[^"]* картина… [^"]*">/, 'a long text is cut between words for Google');
    const listed = base.read('index.html').split('<!-- ko:catalog -->')[1].split('<!-- /ko:catalog -->')[0];
    assert.ok(listed.includes('<a href="z/hory-b-lis-b-x.html">Гори &amp; &lt;b&gt;ліс&lt;/b&gt;  x </a>'), listed);
    base.db = was;
    assert.equal((await base.robot()).code, 0);
    assert.deepEqual(fs.readdirSync(path.join(base.dir, 'z')).sort(), ['inshi-roboty.html', 'misto.html', 'more.html']);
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
    assert.deepEqual(fs.readdirSync(path.join(base.dir, 'en/z')), ['more.html'], 'a hall left empty loses its page');
    base.db = JSON.parse(JSON.stringify(good));
    assert.equal((await base.robot()).code, 0, 'growing back needs no permission');
  });
});

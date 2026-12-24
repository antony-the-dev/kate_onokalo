// The site in a browser on a make-believe base: the ways of a visitor, on a phone and on a computer.
import { describe, before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { start, id } from './base.mjs';
import { launch, open, watch, until } from './browser.mjs';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true }, DESK = {};
let browser;
before(async () => { browser = await launch(); });
after(() => browser.close());

const run = (name, f) => test(name, async (t) => {
  const base = await start(); t.after(() => base.stop());
  const pages = [];
  base.visit = async (path = '', options = DESK) => {
    const page = await open(browser, base.url + path, options); pages.push(page);
    page.asked = []; // Telegram opens in a window of its own: only its address is kept
    await page.exposeFunction('asked', (u) => { page.asked.push(u); });
    await page.evaluate(() => { window.open = (u) => { window.asked(String(u)); return null; }; });
    await page.waitForSelector('#halls .s-plate, #halls .dc-hang', { state: 'attached' });
    return page;
  };
  await f(base, t);
  for (const p of pages) { assert.deepEqual(p.errors, []); assert.equal(await p.evaluate(() => window.hacked), undefined, 'a text of the base has run as code'); }
});
const card = (page) => page.locator('.dc-modal[data-sheet="work"]');
const words = async (what) => (await what.textContent()).replace(/\s+/g, ' ');
const cartButton = (page) => page.locator('.dc-hright button', { has: page.locator('.dc-cart-ico') });
const count = async (page) => Number((await cartButton(page).textContent()).replace(/\D/g, '') || 0);
const goHall = (page, name) => page.locator('#halls .s-plate', { hasText: name }).evaluate((a) => a.click());
const hallCard = (page, title) => page.locator('#halls .dc-hang .dc-work', { hasText: title });

// every check has a base and a window of its own, so they go side by side
describe('the site', { concurrency: Math.max(1, os.availableParallelism() - 1) }, () => {

for (const [device, options] of Object.entries({ phone: PHONE, computer: DESK })) {
  run(`a hall → a painting → the next one → Back → the cart → the order (${device})`, async (base) => {
    const page = await base.visit('', options);
    await goHall(page, 'Море');
    await hallCard(page, 'Ранок').waitFor();
    assert.equal(await page.locator('#halls .s-hangf').count(), 6, 'hidden works are not shown');
    await hallCard(page, 'Ранок').locator('[data-art]').click();
    await card(page).waitFor();
    assert.equal(new URL(page.url()).hash, '#work-' + id(1));
    assert.match(await words(card(page)), /Ранок.*Перший опис\..*40 × 40 см.*2 500 ₴/);
    await page.keyboard.press('ArrowRight');
    await until('the next painting', async () => /Вечір/.test(await card(page).textContent()));
    await page.locator('.k-modal-13').click();
    await until('one work in the cart', async () => (await count(page)) === 1);
    await page.goBack();
    await card(page).waitFor({ state: 'detached' });
    assert.ok(await hallCard(page, 'Ранок').isVisible(), 'the hall is still open');
    await hallCard(page, 'Ранок').locator('.dc-add').click();
    await until('two works in the cart', async () => (await count(page)) === 2);
    await cartButton(page).click();
    const cart = page.locator('[data-sheet="cart"]');
    await cart.waitFor();
    assert.match(await words(cart), /7 300 ₴/);
    await page.locator('.k-cart-17').click();
    const url = await until('Telegram opens', () => page.asked[0]), text = decodeURIComponent(url).replace(/\s/g, ' ');
    assert.match(url, /^https:\/\/t\.me\//);
    for (const part of ['Ранок', 'Вечір', '7 300']) assert.ok(text.includes(part), part);
  });
}

run('sold and reserved works cannot be bought, a work without a price is asked about', async (base) => {
  const page = await base.visit();
  await goHall(page, 'Море');
  await hallCard(page, 'Продана').waitFor();
  for (const title of ['Продана', 'У резерві']) assert.doesNotMatch(await hallCard(page, title).textContent(), /₴|кошик/i);
  // a link into the cart from the time before the sale
  await page.evaluate((x) => { localStorage.setItem('ko_cart', JSON.stringify(['w' + x])); }, id(4));
  await page.reload(); await page.waitForSelector('#halls', { state: 'attached' });
  await until('the cart is empty', async () => (await count(page)) === 0);
});

run('texts of the artist stay texts', async (base) => {
  const page = await base.visit('#work-' + id(8));
  await card(page).waitFor();
  assert.ok((await card(page).textContent()).includes('"Лапки" & <b>теги</b> </script> {{ x }}'));
  assert.ok((await card(page).textContent()).includes('<img src=x onerror="window.hacked=1"> і {{ hacked }}'));
});

// ---------- links ----------
const addNew = (base, hall = 'Море') => base.db.items.push({ ...base.db.items[0], id: id(50), title: 'Щойно додана', title_en: 'Just added', hall, sort_order: 99, created_at: new Date().toISOString() });

run('a link to a painting opens its card, also when the robot has not seen the painting yet', async (base) => {
  addNew(base);
  for (const [path, title] of [[`#work-${id(1)}`, 'Ранок'], [`#work-${id(50)}`, 'Щойно додана'], [`w/${id(50)}.html`, 'Щойно додана'], [`en/w/${id(50)}.html`, 'Just added']]) {
    const page = await base.visit(path);
    await card(page).waitFor();
    assert.ok((await card(page).textContent()).includes(title), path);
  }
});

run('a slow answer of the base does not pull a visitor back to the painting of the link', async (base) => {
  addNew(base, 'Місто');
  let answer; base.hold = new Promise((ok) => { answer = ok; });
  const page = await base.visit(`#work-${id(50)}`);
  await goHall(page, 'Місто');
  await hallCard(page, 'Без ціни').waitFor();
  answer();
  await hallCard(page, 'Щойно додана').waitFor();
  assert.equal(await card(page).count(), 0);
  assert.equal(new URL(page.url()).hash, '#hall-misto');
});

run('an unknown address offers the way home', async (base) => {
  const page = await open(browser, base.url + 'no-such-page');
  assert.match(await page.textContent('h1'), /не знайдено/);
  await page.close();
});

// The rules of halls, order, sizes and prices are written twice: in index.html and in the generator.
run('the page of a painting says the same as its card and leads to the hall it hangs in', async (base) => {
  const db = base.db, of = (n) => db.items.find((i) => i.id === id(n));
  db.items.forEach((i) => { if (i.hall === 'Море') { i.hall = 'Зала I · Море'; i.hall_en = 'Hall I · The Sea'; } });
  Object.assign(db.halls[0], { name: 'Зала I · Море', name_en: 'Hall I · The Sea' });
  Object.assign(of(9), { hall: 'Зала IV · Нова', hall_en: 'Hall IV · New' }); // a hall the table does not know
  for (const x of [of(1), of(2), of(3), ...db.halls]) x.sort_order = 1; // two devices can give out one place twice
  db.items.reverse(); db.halls.reverse();
  await base.robot();
  const page = await base.visit();
  for (const lang of ['uk', 'en']) {
    if (lang === 'en') { await page.goto(base.url + '?lang=en'); await page.waitForSelector('#halls .s-plate', { state: 'attached' }); }
    const order = [];
    for (const href of await page.$$eval('#halls .s-plate', (l) => l.map((a) => a.getAttribute('href')))) {
      await page.evaluate((h) => { location.hash = h; }, href);
      await until('the hall ' + href, () => page.evaluate((h) => document.querySelector('.dc-chips [data-active="true"]')?.getAttribute('href') === h, href));
      order.push(...await page.$$eval('#halls .s-hangf', (l) => l.map((a) => a.dataset.art)));
    }
    const listed = await page.$$eval('.dc-catalog a', (l) => l.map((a) => a.getAttribute('href').replace(/^.*\/|\.html$/g, '')));
    assert.equal(listed.length, 9);
    assert.deepEqual(order, listed, 'halls and works stand in the same order');
    for (const n of listed) {
      const said = await page.evaluate(async (path) => {
        const d = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html'), t = (q) => (d.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim();
        return { title: t('h1'), hall: t('.crumbs a:last-child'), size: t('.meta').match(/\d+ × \d+ \S+/)?.[0] || '', price: t('.price b'), text: t('.desc'), slug: d.querySelector('.crumbs a:last-child').hash };
      }, (lang === 'en' ? 'en/w/' : 'w/') + n + '.html');
      await page.evaluate((h) => { location.hash = h; }, '#work-' + n);
      await until('the card of ' + said.title, async () => await card(page).count() && (await words(card(page))).includes(said.title));
      const shown = await words(card(page));
      for (const k of ['hall', 'size', 'price', 'text']) assert.ok(shown.includes(said[k]), `${lang}, ${said.title}, ${k}: «${said[k]}» is not on the card: ${shown}`);
      await page.keyboard.press('Escape'); await card(page).waitFor({ state: 'detached' });
      await until(`the address of the hall under «${said.title}»`, () => new URL(page.url()).hash === said.slug);
    }
  }
});

// ---------- the cart in two tabs ----------
run('two open tabs share one cart', async (base) => {
  const one = await base.visit(), two = await one.context().newPage();
  watch(two); await two.goto(base.url); await two.waitForSelector('#halls .s-plate', { state: 'attached' });
  const add = async (page, hall, title) => { await goHall(page, hall); await hallCard(page, title).locator('.dc-add').click(); };
  await add(one, 'Море', 'Ранок');
  await until('the other tab knows', async () => (await count(two)) === 1);
  await add(two, 'Море', 'Вечір');
  await until('both have two', async () => (await count(one)) === 2 && (await count(two)) === 2);
  assert.deepEqual(await one.evaluate(() => JSON.parse(localStorage.getItem('ko_cart'))), ['w' + id(1), 'w' + id(2)]);
  assert.deepEqual(two.errors, []);
});

run('a browser that cannot save keeps the cart while the page is open', async (base) => {
  const page = await base.visit();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await goHall(page, 'Море'); await hallCard(page, 'Ранок').locator('.dc-add').click();
  await until('one work in the cart', async () => (await count(page)) === 1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the visitor is back from another tab
  await page.waitForTimeout(500);
  assert.equal(await count(page), 1);
});

// ---------- the base ----------
run('an open page follows the artist: a painting sold a moment ago cannot be bought', async (base) => {
  const page = await base.visit();
  await goHall(page, 'Море');
  await hallCard(page, 'Ранок').locator('.dc-add').waitFor();
  await until('the page listens', () => base.sockets.size > 0, 8000);
  base.db.settings.find((s) => s.key === 'status').value = JSON.stringify({ [id(1)]: 'sold' });
  base.live();
  await until('sold', async () => !/₴/.test(await hallCard(page, 'Ранок').textContent()));
});

run('without the base the page shows the works it was published with', async (base) => {
  base.broken = () => true;
  const page = await base.visit();
  await goHall(page, 'Море');
  await hallCard(page, 'Ранок').waitFor();
  assert.doesNotMatch(await hallCard(page, 'Продана').textContent(), /₴/);
});

// ---------- languages and themes ----------
run('English: no Ukrainian word on the page but the artist\'s own', async (base) => {
  for (const it of base.db.items) for (const k of ['title', 'hall', 'size', 'tech', 'description']) if (/[а-яіїєґ]/i.test(it[k + '_en'])) it[k + '_en'] = 'x';
  await base.robot();
  for (const options of [PHONE, DESK]) {
    const page = await base.visit('?lang=en', options);
    await goHall(page, 'Sea');
    await page.waitForSelector('#halls .dc-hang');
    const left = await page.evaluate(() => {
      const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) if (/[а-яіїєґ]/i.test(n.data) && !n.parentElement.closest('script, style, template, noscript')) out.push(n.data.trim().slice(0, 60));
      document.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((e) => ['aria-label', 'title', 'alt', 'placeholder'].forEach((a) => { const v = e.getAttribute(a); if (v && /[а-яіїєґ]/i.test(v)) out.push(a + ': ' + v.slice(0, 60)); }));
      return out;
    });
    assert.deepEqual(left, []);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  }
});

run('the theme and the language are remembered', async (base) => {
  const page = await base.visit(), theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.equal(await theme(), 'dark');
  await page.locator('.k-head-8').click(); await until('light', async () => (await theme()) === 'light');
  await page.locator('.k-head-7').click(); await until('English', async () => (await page.evaluate(() => document.documentElement.lang)) === 'en');
  await page.goto(base.url);
  assert.equal(await theme(), 'light');
  await until('still English', async () => (await page.evaluate(() => document.documentElement.lang)) === 'en');
});

// ---------- the width ----------
for (const width of [320, 390, 768, 1024, 1280, 1920]) {
  run(`nothing sticks out sideways at ${width} px`, async (base) => {
    const page = await base.visit('', { viewport: { width, height: 800 }, hasTouch: width < 1000 });
    const wide = async (where) => {
      const out = await page.evaluate(() => {
        const w = document.documentElement.clientWidth, over = document.documentElement.scrollWidth - w;
        return over > 0 ? [over + ' px', ...[...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 5).map((e) => e.tagName + '.' + e.className)] : [];
      });
      assert.deepEqual(out, [], where);
    };
    for (const lang of ['ua', 'en']) {
      if (lang === 'en') { await page.goto(base.url + '?lang=en'); await page.waitForSelector('#halls .s-plate', { state: 'attached' }); }
      await wide('the page, ' + lang);
      await goHall(page, lang === 'en' ? 'Sea' : 'Море'); await page.waitForSelector('#halls .dc-hang');
      await wide('a hall, ' + lang);
      await page.locator('#halls .dc-hang [data-art]').nth(2).click(); await card(page).waitFor();
      await wide('a card, ' + lang);
      const box = await card(page).locator('img').first().boundingBox();
      assert.ok(box.x >= -1 && box.x + box.width <= width + 1, 'the painting is whole');
      await page.keyboard.press('Escape'); await card(page).waitFor({ state: 'detached' });
    }
  });
}

run('the menu of a phone opens a hall and a section, Back closes it', async (base) => {
  const page = await base.visit('', PHONE), menu = page.locator('.dc-mmenu');
  await page.locator('.dc-header-inner .dc-burger').click(); await menu.waitFor();
  await page.goBack(); await menu.waitFor({ state: 'detached' });
  await page.locator('.dc-header-inner .dc-burger').click(); await menu.locator('a', { hasText: 'Місто' }).click();
  await page.waitForSelector('#halls .dc-hang'); await menu.waitFor({ state: 'detached' });
  assert.equal(new URL(page.url()).hash, '#hall-misto');
  await page.goBack();
  await page.waitForSelector('#halls .s-plate', { state: 'attached' });
  assert.equal(page.url(), base.url, 'Back stays on the site');
});

run('a visitor who asked for less motion gets still pictures', async (base) => {
  const page = await base.visit('', { ...DESK, reducedMotion: 'reduce' });
  await page.waitForTimeout(500);
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).map((a) => a.animationName || a.transitionProperty));
  assert.deepEqual(moving, []);
});

});

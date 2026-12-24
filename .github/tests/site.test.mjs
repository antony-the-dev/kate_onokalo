// The site in a browser on a make-believe base: the ways of a visitor, on a phone and on a computer.
import { describe, before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, id } from './base.mjs';
import { launch, open, shut, watch, until } from './browser.mjs';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true }, DESK = {};
let browser;
before(async () => { browser = await launch(); });
after(() => browser.close());

const run = (name, f) => test(name, async (t) => {
  const base = await start(); t.after(async () => { await shut(browser, base.url); await base.stop(); });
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
// the card has come in. While it enters, its cross and its light move with it; a busy machine starts the entrance late
const entered = async (page) => { await card(page).waitFor(); await card(page).evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).filter((a) => a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished))); };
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

run('a link to the page of a hall opens the hall on the site while the robot has not made the page', async (base) => {
  addNew(base, 'Нова зала');
  for (const [path, lang] of [['z/nova-zala.html', 'uk'], ['en/z/nova-zala.html', 'en']]) {
    const page = await base.visit(path);
    await hallCard(page, lang === 'en' ? 'Just added' : 'Щойно додана').waitFor();
    assert.deepEqual(await page.evaluate(() => [location.hash, document.documentElement.lang]), ['#hall-nova-zala', lang], path);
  }
  const page = await base.visit('z/nema-takoi.html'); // a hall that was renamed: the wall of all halls
  await page.locator('#halls .s-plate').first().waitFor();
  assert.equal(await page.locator('#halls .dc-hang').count(), 0);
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
run('the pages of a painting and of a hall say the same as the site and lead to each other', async (base) => {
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
    const order = [], halls = [], pageOf = (h) => (lang === 'en' ? 'en/z/' : 'z/') + h.href.slice(6) + '.html';
    for (const href of await page.$$eval('#halls .s-plate', (l) => l.map((a) => a.getAttribute('href')))) {
      await page.evaluate((h) => { location.hash = h; }, href);
      await until('the hall ' + href, () => page.evaluate((h) => document.querySelector('.dc-chips [data-active="true"]')?.getAttribute('href') === h, href));
      const works = await page.$$eval('#halls .s-hangf', (l) => l.map((a) => a.dataset.art));
      order.push(...works);
      halls.push({ href, works, ...await page.evaluate(() => { const t = (q) => (document.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim(); return { label: t('.k-halls-15 .k-eyebrow'), title: t('.k-halls-16'), note: t('.k-halls-17'), count: t('.k-halls-18 > span:last-child') }; }) });
    }
    const listed = await page.$$eval('.dc-catalog p > a', (l) => l.map((a) => a.getAttribute('href').replace(/^.*\/|\.html$/g, '')));
    assert.equal(listed.length, 9);
    assert.deepEqual(order, listed, 'halls and works stand in the same order');
    assert.deepEqual(await page.$$eval('.dc-catalog b a', (l) => l.map((a) => [a.getAttribute('href'), a.textContent])), halls.map((h) => [pageOf(h), h.title]), 'the list of all works leads to the pages of the halls');
    for (const h of halls) {
      const said = await page.evaluate(async (path) => {
        const d = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html'), t = (q) => (d.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim();
        return { label: t('.crumbs [aria-current]'), title: t('h1'), count: t('.meta').split(' · ')[0], note: t('.desc'), href: d.querySelector('.actions a').hash, works: [...d.querySelector('.more').querySelectorAll('.grid a')].map((a) => a.getAttribute('href').replace(/^.*\/|\.html$/g, '')) };
      }, pageOf(h));
      if (!h.note) said.note = ''; // without the artist's words the page has a neutral text, the site has none
      assert.deepEqual(said, h, `${lang}: the page of the hall says what the hall says on the site`);
    }
    for (const n of listed) {
      const said = await page.evaluate(async (path) => {
        const d = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html'), t = (q) => (d.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim();
        return { title: t('h1'), hall: t('.crumbs a:last-child'), size: t('.meta').match(/\d+ × \d+ \S+/)?.[0] || '', price: t('.price b'), text: t('.desc'), slug: d.querySelector('.back').hash, crumb: d.querySelector('.crumbs a:last-child').getAttribute('href') };
      }, (lang === 'en' ? 'en/w/' : 'w/') + n + '.html');
      assert.equal(said.crumb, '../z/' + said.slug.slice(6) + '.html', `${lang}, ${said.title}: the page of its hall`);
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

// ---------- low screens: a phone on its side, a small one, one inside another app ----------
const STORY = 'Ця робота народилася після довгої прогулянки набережною, коли місто ще спало, а вода вже світилася. '.repeat(4);
for (const [width, height] of [[844, 390], [844, 330], [667, 375], [568, 320], [390, 560], [320, 460], [1280, 720]]) {
  run(`a low screen, ${width} × ${height}: the painting, the works in the cart and the photo are seen`, async (base) => {
    base.db.items.forEach((x) => { x.description = STORY; });
    base.db.settings.find((s) => s.key === 'etsy_url').value = 'https://www.etsy.com/shop/example';
    const page = await base.visit('#work-' + id(2), { viewport: { width, height }, hasTouch: width < 1000 });
    await page.evaluate((l) => localStorage.setItem('ko_cart', JSON.stringify(l)), [1, 2, 3, 6].map((n) => 'w' + id(n)));
    // [top, bottom, left, right] of an element, and what lies in its middle
    const seen = (what) => page.evaluate((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom, innerHeight) - Math.min(r.height, innerHeight) / 2); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: r.width, height: r.height, open: e.contains(t) || (t && t.contains(e)) }; }, what);
    const whole = async (what, name) => { let r; await until(() => name + ' is seen whole: ' + JSON.stringify(r), async () => { r = await seen(what); return r.top >= -1 && r.bottom <= height + 1 && r.left >= -1 && r.right <= width + 1 && r.open; }); return r; };
    await card(page).waitFor();
    await whole('.dc-fit', 'the painting at the opening');
    if (width > 640) { // two columns: it stays while the text scrolls
      await card(page).evaluate((e) => { e.scrollTop = e.scrollHeight; });
      await whole('.dc-fit', 'the painting at the end of the text');
      assert.ok(await page.locator('.k-modal-16').isVisible());
    }
    await page.reload(); await page.waitForSelector('.k-close-btn'); await page.locator('.k-close-btn').click();
    await cartButton(page).click(); await page.waitForSelector('.k-cart-7');
    const top = (await whole('.k-cart-2', 'the head of the cart')).bottom, sum = await whole('.k-cart-14', 'the sum and the button');
    assert.ok(sum.top - top >= 100, 'room for the works: ' + (sum.top - top) + ' px');
    await whole('.k-cart-17', 'the button');
    await page.evaluate(() => { for (const e of [document.querySelector('.k-cart-1'), document.querySelector('.k-cart-5')]) e.scrollTop = e.scrollHeight; });
    await whole('.k-cart-20', 'the last line'); await whole('.k-cart-4', 'the cross'); await whole('.k-cart-17', 'the button at the end');
    await page.locator('.k-cart-4').click();
    if (width > height && height < 520) {
      await page.locator('.dc-proj figure, .s-drift figure, [data-proj]').first().evaluate((e) => e.click());
      await page.waitForSelector('.dc-lbfit');
      const photo = await whole('.dc-lbfit', 'the photo');
      assert.ok(photo.height > height * 0.75 || photo.width > width * 0.5, 'the photo is large: ' + JSON.stringify(photo));
      await whole('.k-lb-3', 'its button'); await whole('.k-lb-1', 'its arrows');
    }
  });
}

for (const [width, height] of [[390, 844], [844, 390], [1280, 720]]) {
  run(`the cross of a long card stays in sight, the light stays with the painting (${width} × ${height})`, async (base) => {
    base.db.items.forEach((x) => { x.description = STORY.repeat(3); });
    const page = await base.visit('#work-' + id(2), { viewport: { width, height }, hasTouch: width < 1000 }); await entered(page); await page.waitForTimeout(500);
    const at = () => page.evaluate(() => ['.k-close-btn', '.dc-amb', '.dc-fit', '.k-modal-5'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
    const [cross, light, painting, title] = await at();
    await card(page).evaluate((e) => { e.scrollTop = 150; }); const now = await at();
    assert.equal(now[3], title - 150, 'the text has scrolled'); assert.equal(now[0], cross); assert.equal(now[1] - now[2], light - painting);
    await page.locator('.k-close-btn').click(); await card(page).waitFor({ state: 'detached' });
  });
}

run('a keyboard in the cart of a low window: what is focused is not under the head or the sum', async (base) => {
  const page = await base.visit('', { viewport: { width: 1366, height: 625 } }), works = base.db.items.filter((x) => x.cat === 'paintings' && !x.hidden && x.price && !/sold|reserved/.test(JSON.parse(base.db.settings.find((s) => s.key === 'status').value)[x.id]));
  await page.evaluate((l) => localStorage.setItem('ko_cart', JSON.stringify(l)), works.map((x) => 'w' + x.id)); await page.reload();
  await until('the cart is full', async () => (await count(page)) === works.length); assert.ok(works.length > 4);
  await cartButton(page).click(); await page.waitForSelector('.k-cart-7');
  const covered = [], look = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === t || e.contains(t) ? '' : e.className + ' at ' + Math.round(r.top); });
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < works.length + 4; i++) { await page.keyboard.press(key); await page.waitForTimeout(20); covered.push(await look()); }
  assert.deepEqual(covered.filter(Boolean), []);
});

run('a hall on a phone on its side: a painting fits the screen', async (base) => {
  const page = await base.visit('', { viewport: { width: 844, height: 390 }, hasTouch: true });
  await goHall(page, 'Море'); await hallCard(page, 'Ранок').waitFor();
  const [frame, head] = await page.evaluate(() => [document.querySelector('#halls .s-hangf').offsetHeight, document.querySelector('header').offsetHeight]);
  assert.ok(frame <= 390 - head, `${frame} px under a header of ${head} px`);
});

run('an older browser, which does not know the unit svh, shows the paintings too', async (base) => {
  const file = path.join(base.dir, 'index.html'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('svh', 'zvh'));
  for (const options of [PHONE, DESK]) {
    const page = await base.visit('', options);
    const size = (what) => page.evaluate((s) => { const e = document.querySelector(s); return Math.min(e.offsetWidth, e.offsetHeight); }, what);
    assert.ok(await size('.s-work .s-cut') > 150, 'the wall'); assert.ok(await size('#top') > 300, 'the first screen');
    await page.locator('.s-work .s-cut').first().evaluate((e) => e.click()); await card(page).waitFor(); assert.ok(await size('.dc-fit') > 200, 'the card');
    await page.locator('.k-close-btn').click(); await page.locator('[data-proj]').first().evaluate((e) => e.click()); await page.waitForSelector('.dc-lbfit'); assert.ok(await size('.dc-lbfit') > 200, 'the photo');
  }
});

run('the message about an order stands in the middle and is read whole', async (base) => {
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    const page = await base.visit('', { viewport: { width, height } });
    await page.evaluate((l) => localStorage.setItem('ko_cart', l), JSON.stringify(['w' + id(1)])); await page.reload(); await until('one work in the cart', async () => (await count(page)) === 1);
    await page.evaluate(() => { window.open = () => null; }); await cartButton(page).click(); await page.locator('.k-cart-17').click();
    const [left, right] = await page.locator('.dc-toast').evaluate(async (e) => { await Promise.all(e.getAnimations().map((a) => a.finished)); const r = e.getBoundingClientRect(); return [r.left, innerWidth - r.right]; });
    assert.ok(left >= 8 && Math.abs(left - right) <= 1, `${width}: ${left} px on the left, ${right} px on the right`);
  }
});

// ---------- a finger ----------
run('a pulled card follows the finger: a short pull lets it back, a long one closes it, sideways is the next work', async (base) => {
  const page = await base.visit('#work-' + id(2), { viewport: { width: 390, height: 844 }, hasTouch: true });
  await entered(page);
  // a finger over [x, y] points; lifted when `up`
  const finger = (points, up) => card(page).evaluate(async (el, [points, up]) => {
    const tell = (type, [x, y], on) => { const e = new Event(type, { bubbles: true, cancelable: true }), t = [{ clientX: x, clientY: y }]; e.touches = on ? t : []; e.changedTouches = t; el.dispatchEvent(e); };
    const last = points[points.length - 1]; if (!window.finger) { tell('touchstart', points[0], true); window.finger = true; }
    for (const p of points) { tell('touchmove', p, true); await new Promise((ok) => setTimeout(ok, 30)); }
    if (up) { tell('touchend', last, false); window.finger = false; }
  }, [points, up]);
  const at = () => page.evaluate(() => ['.k-modal-1', '.dc-amb', '.k-close-btn'].map((s) => { const e = document.querySelector(s); return [Math.round(e.getBoundingClientRect().top), Number(getComputedStyle(e).opacity)]; }));
  const [[top], [, glow]] = await at();
  await finger([[195, 300], [195, 330], [195, 360], [195, 400]]);
  const [[pulled, seen], [, dimmed], [, cross]] = await at();
  assert.ok(pulled > top + 80, `the card moved from ${top} to ${pulled}`); assert.equal(seen, 1); assert.ok(dimmed < glow && cross < 1, 'the rest fades');
  await finger([[195, 360], [195, 330], [195, 305]], true);
  await until('back in its place', async () => String((await at())[0]) === String([top, 1])); await page.waitForTimeout(350);
  assert.deepEqual((await at())[0], [top, 1]);
  await finger([[300, 400], [240, 402], [180, 404]], true); await until('the next work', async () => !(await page.url().includes(id(2))));
  await card(page).waitFor(); await finger([[195, 200], [195, 300], [195, 420], [195, 520]], true);
  await until('closed', async () => !(await card(page).count()));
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

// ---------- no work done twice ----------
run('the page is downloaded once, a tap does not restyle all of it', async (base) => {
  const page = await base.visit('', PHONE), times = [];
  page.on('request', (r) => { if (r.url() === base.url) times.push(r.resourceType()); });
  await page.reload(); await page.waitForSelector('#halls .s-plate, #halls .dc-hang', { state: 'attached' }); await page.waitForTimeout(500);
  assert.deepEqual(times, ['document']);
  // every writing of <html lang> restyles the page, that of the same value too
  await page.evaluate(() => { window.written = 0; new MutationObserver((l) => { window.written += l.length; }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); });
  const written = () => page.evaluate(() => window.written);
  await goHall(page, 'Море'); await hallCard(page, 'Ранок').locator('[data-art]').click(); await card(page).waitFor(); await page.goBack(); await until('the card closed', async () => !(await card(page).count()));
  assert.equal(await written(), 0);
  await page.locator('.dc-hright button').first().click(); await until('English', () => page.evaluate(() => document.documentElement.lang === 'en'));
  assert.equal(await written(), 1);
});

// WebKit hands over an empty picture of an <img> that it is decoding at that moment; here every <img> is handed over empty
run('the painting of the first screen gets into the wind whole, without black holes', async (base) => {
  const page = await base.visit('', { viewport: { width: 844, height: 390 }, hasTouch: true });
  await page.addInitScript(() => { const real = window.createImageBitmap; window.createImageBitmap = (what, ...rest) => real.call(window, what instanceof HTMLImageElement ? document.createElement('canvas') : what, ...rest); });
  await page.reload(); await until('the first screen is alive', () => page.evaluate(() => document.querySelector('#top')?.getAttribute('data-live')), 15000);
  await page.waitForTimeout(1500);
  const shot = (await page.screenshot()).toString('base64');
  const black = await page.evaluate(async (shot) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + shot; await img.decode();
    const c = document.createElement('canvas'); c.width = 211; c.height = 98; const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 60) n++;
    return n / (c.width * c.height);
  }, shot);
  assert.ok(black < 0.1, `${Math.round(black * 100)}% of the first screen is black`);
});

run('a visitor who asked for less motion gets still pictures', async (base) => {
  const page = await base.visit('', { ...DESK, reducedMotion: 'reduce' });
  await page.waitForTimeout(500);
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 1).map((a) => a.animationName || a.transitionProperty));
  assert.deepEqual(moving, []);
});

});

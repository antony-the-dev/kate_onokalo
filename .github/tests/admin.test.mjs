// The admin in a browser on a make-believe base. Above all: nothing the artist has made may get lost.
import { describe, before, after, test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import path from 'node:path';
import { start, id, REPO } from './base.mjs';
import { launch, open, shut, until } from './browser.mjs';

const HOUR = 36e5;
let browser;
before(async () => { browser = await launch(); });
after(() => browser.close());

const signIn = async (base, query = '', options) => {
  const page = await open(browser, base.url + 'admin.html' + query, options);
  page.asked = [];
  page.on('dialog', (d) => { page.asked.push(d.message()); d.accept(); });
  await page.fill('#email', 'artist@example.com'); await page.fill('#pass', 'right'); await page.click('#loginBtn');
  await page.waitForSelector(query ? '#extra .card' : '#list .item');
  return page;
};
const tab = (page, cat) => page.click(`#tabs .tab[data-cat="${cat}"]`);
// the message on the screen, taken off so that the next one is not mixed up with it
const said = (page, text) => until(`the message «${text}»`, () => page.evaluate((x) => { const t = document.querySelector('#toast'); if (!t.textContent.includes(x)) return false; t.textContent = ''; return true; }, text));
const op = (page, act, n) => page.click(`#list [data-act="${act}"][data-id="${id(n)}"]`);
const row = (base, n) => base.db.items.find((i) => i.id === id(n));
const lost = (base) => base.used().filter((f) => !base.files.has(f));
const run = (name, f) => test(name, async (t) => { const base = await start(); t.after(async () => { await shut(browser, base.url); await base.stop(); }); await f(base, t); });

// every check has a base and a window of its own, so they go side by side
describe('the admin', { concurrency: Math.max(1, os.availableParallelism() - 1) }, () => {

// ---------- everyday work ----------
run('a new painting with a photo: a row, two files, the right size in the name', async (base) => {
  const page = await signIn(base);
  await page.click('#addBtn');
  await page.fill('#edTua', 'Нова'); await page.fill('#edPrice', '1500'); await page.fill('#edSize', '40x40');
  await page.selectOption('#edHall', 'Море');
  await page.setInputFiles('#edImg', path.join(REPO, 'img/og-1200.jpg'));
  await page.click('#edSave');
  await said(page, 'Збережено');
  const it = base.db.items.at(-1);
  assert.deepEqual([it.title, it.title_en, it.price, it.hall, it.hall_en, it.sort_order], ['Нова', 'Нова', 1500, 'Море', 'The Sea', 11]);
  assert.match(it.img, /-1200x630-full\.webp$/);
  assert.deepEqual(lost(base), []);
  assert.deepEqual(page.errors, []);
});

run('edit, hide, move, sell, rename a hall, delete', async (base) => {
  const page = await signIn(base);
  await op(page, 'edit', 1);
  await page.fill('#edPrice', '2600'); await page.click('#edSave'); await said(page, 'Збережено');
  assert.equal(row(base, 1).price, 2600);
  await op(page, 'hide', 2); await said(page, 'Сховано');
  assert.equal(row(base, 2).hidden, true);
  await op(page, 'down', 1); await said(page, 'Порядок змінено');
  assert.deepEqual([row(base, 1).sort_order, row(base, 2).sort_order], [2, 1]);
  await page.click(`#list [data-st="sold"][data-id="${id(1)}"]`);
  await said(page, 'Збережено');
  assert.equal(JSON.parse(base.setting('status'))[id(1)], 'sold');
  await tab(page, 'halls');
  await op(page, 'edit', 101);
  await page.fill('#heName', 'Океан'); await page.click('#heSave'); await said(page, 'Збережено');
  assert.equal(row(base, 1).hall, 'Океан', 'the works move with their hall');
  await tab(page, 'paintings');
  await op(page, 'del', 6); await said(page, 'Видалено');
  assert.equal(row(base, 6), undefined);
  assert.deepEqual([...base.files.keys()].filter((f) => f.startsWith(id(6))), [], 'the photo goes with the work');
  assert.deepEqual(lost(base), []);
  assert.deepEqual(page.errors, []);
});

// ---------- the clean-up of the storage ----------
const orphan = (base, name, hours = 48) => base.files.set(name, { body: Buffer.alloc(1000), at: Date.now() - hours * HOUR });
const cleanUp = async (page) => {
  await page.click('#cleanBtn');
  await until('the end of the clean-up', async () => /Видалено|немає|Помилка|не видаляю/.test(await page.textContent('#cleanLog')) && !(await page.evaluate(() => busy)));
  return page.textContent('#cleanLog');
};

run('the clean-up removes a file nobody names and nothing else', async (base) => {
  orphan(base, id(1) + '/gone-10x10-full.webp'); orphan(base, id(77) + '/gone-10x10-full.webp');
  const before = base.files.size, page = await signIn(base, '?tools');
  assert.match(await cleanUp(page), /Видалено файлів: 2 з 2/);
  assert.equal(base.files.size, before - 2);
  assert.deepEqual(lost(base), []);
  assert.equal(page.asked.length, 1, 'it asks first');
});

run('the clean-up on a page that has been open for long spares photos added since from another device', async (base) => {
  const phone = await signIn(base, '?tools');
  // meanwhile the computer replaces a photo and adds a work
  for (const n of [1, 300]) {
    const name = `${id(n)}/new-10x10-`;
    orphan(base, name + 'full.webp'); orphan(base, name + 'thumb.webp');
    const img = base.api + '/storage/v1/object/public/items/' + name + 'full.webp';
    if (n === 1) row(base, 1).img = img; else base.db.items.push({ ...row(base, 2), id: id(n), img });
  }
  await cleanUp(phone);
  assert.deepEqual(lost(base), []);
});

run('the clean-up spares a photo that is just being added and photos the published page still names', async (base) => {
  orphan(base, id(78) + '/fresh-10x10-full.webp', 1);
  const old = base.used().slice(0, 2);
  row(base, 1).img = row(base, 2).img; // replaced after the robot's last run
  const page = await signIn(base, '?tools');
  await cleanUp(page);
  assert.ok(base.files.has(id(78) + '/fresh-10x10-full.webp'), 'younger than a day');
  assert.deepEqual(old.filter((f) => !base.files.has(f)), [], 'still on the published page');
});

for (const [what, broken] of Object.entries({
  'the list of works does not come': (q) => /rest\/v1\/items/.test(q.url),
  'the settings do not come': (q) => /rest\/v1\/settings/.test(q.url),
  'the list of files does not come': (q) => /object\/list/.test(q.url)
})) {
  run('the clean-up deletes nothing when ' + what, async (base) => {
    orphan(base, id(1) + '/gone-10x10-full.webp');
    const page = await signIn(base, '?tools'), before = base.files.size;
    base.broken = broken;
    assert.match(await cleanUp(page), /Помилка/);
    assert.equal(base.files.size, before);
  });
  run('… also when it was already so at the opening: ' + what, async (base) => {
    base.broken = broken;
    const page = await open(browser, base.url + 'admin.html?tools');
    page.on('dialog', (d) => d.accept());
    await page.fill('#email', 'artist@example.com'); await page.fill('#pass', 'right'); await page.click('#loginBtn');
    await page.waitForTimeout(400);
    const before = base.files.size;
    await tab(page, 'paintings'); await tab(page, 'settings');
    if (await page.$('#cleanBtn')) await cleanUp(page);
    assert.equal(base.files.size, before);
  });
}

run('the clean-up deletes nothing when the base is empty', async (base) => {
  const page = await signIn(base, '?tools'), before = base.files.size;
  base.db.items = [];
  await cleanUp(page);
  assert.equal(base.files.size, before);
});

// ---------- two devices ----------
run('two devices mark works as sold: both marks stay', async (base) => {
  const [computer, phone] = [await signIn(base), await signIn(base)];
  await computer.click(`#list [data-st="sold"][data-id="${id(1)}"]`); await said(computer, 'Збережено');
  await phone.click(`#list [data-st="reserved"][data-id="${id(2)}"]`); await said(phone, 'Збережено');
  assert.deepEqual(JSON.parse(base.setting('status')), { [id(4)]: 'sold', [id(5)]: 'reserved', [id(1)]: 'sold', [id(2)]: 'reserved' });
  await phone.click(`#list [data-st=""][data-id="${id(4)}"]`); await until('back on sale', () => !JSON.parse(base.setting('status'))[id(4)]);
  assert.equal(JSON.parse(base.setting('status'))[id(1)], 'sold');
});

run('quick clicks one after another on a slow line: every mark stays', async (base) => {
  const page = await signIn(base);
  base.delay = 150;
  await page.evaluate((ids) => ids.forEach((x) => document.querySelector(`#list [data-st="sold"][data-id="${x}"]`).click()), [1, 2, 3].map(id));
  await until('three marks', () => [1, 2, 3].every((n) => JSON.parse(base.setting('status'))[id(n)] === 'sold'));
  assert.equal(JSON.parse(base.setting('status'))[id(5)], 'reserved');
});

run('two devices change texts of the page: both changes stay', async (base) => {
  const [computer, phone] = [await signIn(base), await signIn(base)];
  for (const p of [computer, phone]) { await tab(p, 'page'); await p.waitForSelector('#txtList .txt'); }
  const write = async (page, n, text) => { const r = page.locator('#txtList .txt').nth(n); await r.locator('[data-ua]').fill(text); await r.locator('[data-save]').click(); await said(page, 'Текст збережено'); };
  await write(computer, 0, 'З компʼютера'); await write(phone, 1, 'З телефона');
  assert.deepEqual(Object.values(JSON.parse(base.setting('texts'))).map((t) => t.ua).sort(), ['З компʼютера', 'З телефона'].sort());
});

run('two devices edit one work: each saves only what it has changed', async (base) => {
  const [computer, phone] = [await signIn(base), await signIn(base)];
  await op(phone, 'edit', 1); // stays open on the phone
  await op(computer, 'edit', 1);
  await computer.fill('#edPrice', '9999'); await computer.setInputFiles('#edImg', path.join(REPO, 'img/og-1200.jpg'));
  await computer.click('#edSave'); await said(computer, 'Збережено');
  await phone.fill('#edDesc', 'Новий опис'); await phone.click('#edSave'); await said(phone, 'Збережено');
  assert.deepEqual([row(base, 1).price, row(base, 1).description, row(base, 1).description_en], [9999, 'Новий опис', 'Новий опис']);
  assert.match(row(base, 1).img, /1200x630/, 'the new photo stays');
  assert.deepEqual(lost(base), []);
});

run('two devices edit one hall: each saves only what it has changed', async (base) => {
  const [computer, phone] = [await signIn(base), await signIn(base)];
  for (const p of [computer, phone]) { await tab(p, 'halls'); await op(p, 'edit', 101); }
  await computer.fill('#heNote', 'Новий текст зали'); await computer.click('#heSave'); await said(computer, 'Збережено');
  await phone.fill('#heNameEn', 'Ocean'); await phone.click('#heSave'); await said(phone, 'Збережено');
  const h = base.db.halls.find((x) => x.id === id(101));
  assert.deepEqual([h.name, h.note, h.name_en, h.sort_order], ['Море', 'Новий текст зали', 'Ocean', 1]);
  assert.equal(row(base, 1).hall_en, 'Ocean', 'the works take over the English name');
});

// ---------- a phone ----------
for (const width of [320, 360, 390, 430]) run(`the admin on a phone, ${width} px: every button in reach, nothing to pinch`, async (base) => {
  const page = await signIn(base, '', { viewport: { width, height: 800 }, hasTouch: true, isMobile: browser.browserType().name() !== 'firefox' });
  const fits = (what, box) => page.evaluate(([what, box]) => {
    const seen = (e) => e.offsetParent || getComputedStyle(e).position === 'fixed', edge = document.querySelector(box).getBoundingClientRect(), wrong = [];
    for (const b of document.querySelectorAll(box + ' button')) { const r = b.getBoundingClientRect(); if (seen(b) && (r.left < edge.left - 1 || r.right > edge.right + 1 || r.height < 39)) wrong.push(what + ': ' + b.textContent.trim() + ' ' + [r.left, r.right, r.height].map(Math.round)); }
    for (const f of document.querySelectorAll(box + ' :is(input:not([type=checkbox]), select, textarea)')) if (seen(f) && parseFloat(getComputedStyle(f).fontSize) < 16) wrong.push(what + ': an iPhone zooms into ' + (f.id || f.outerHTML.slice(0, 60)));
    const wide = [...document.querySelectorAll(box), document.documentElement].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => what + ': scrolls sideways ' + (e.id || e.className || e.tagName));
    return wrong.concat(wide);
  }, [what, box]);
  const wrong = await fits('the list', '#app');
  await op(page, 'edit', 1); wrong.push(...await fits('the editor', '#editor .card')); await page.click('#edCancel');
  for (const t of ['halls', 'page', 'projects', 'workshops', 'boxes', 'settings']) { await tab(page, t); if (t === 'page') await page.waitForSelector('#txtList .txt'); wrong.push(...await fits(t, '#app')); }
  await tab(page, 'halls'); await op(page, 'edit', 101); wrong.push(...await fits('the hall editor', '#hallEditor .card'));
  assert.deepEqual(wrong, []);
});

// ---------- hasty fingers ----------
run('two quick taps on «Зберегти» make one work and one hall', async (base) => {
  const page = await signIn(base), works = base.db.items.length, rooms = base.db.halls.length;
  const twice = (button) => page.evaluate((s) => { const b = document.querySelector(s); b.click(); b.click(); }, button);
  base.delay = 150;
  await page.click('#addBtn'); await page.fill('#edTua', 'Одна'); await twice('#edSave'); await said(page, 'Збережено');
  await tab(page, 'halls'); await page.click('#addBtn'); await page.fill('#heName', 'Нова зала'); await twice('#heSave'); await said(page, 'Збережено');
  await page.waitForTimeout(900);
  assert.deepEqual([base.db.items.length - works, base.db.halls.length - rooms], [1, 1]);
});

run('the next window can be saved while the lists are still coming after the last one', async (base) => {
  const page = await signIn(base), rooms = base.db.halls.length;
  await op(page, 'edit', 1); await page.fill('#edPrice', '2600');
  base.delay = 700; await page.click('#edSave'); await said(page, 'Збережено');
  await tab(page, 'halls'); await page.click('#addBtn'); await page.fill('#heName', 'Нова зала'); await page.click('#heSave'); await said(page, 'Збережено');
  assert.equal(base.db.halls.length - rooms, 1);
});

run('a late answer does not put an old list over a fresh one', async (base) => {
  const page = await signIn(base); let slow = true;
  await page.route('**/rest/v1/items?select=*&order=*', async (r) => { const mine = slow; slow = false; const a = await r.fetch(); if (mine) await new Promise((ok) => setTimeout(ok, 1500)); await r.fulfill({ response: a }).catch(() => {}); });
  await op(page, 'hide', 1); await said(page, 'Сховано'); await op(page, 'hide', 2); await said(page, 'Сховано');
  const hidden = () => page.locator('#list .hidden-tag').count(), was = base.db.items.filter((x) => x.cat === 'paintings' && x.hidden).length;
  await until('both are marked', async () => (await hidden()) === was); await page.waitForTimeout(1800);
  assert.equal(await hidden(), was);
});

run('a work that is being saved cannot be closed, copied or deleted halfway', async (base) => {
  const page = await signIn(base), before = { ...row(base, 2) }, works = base.db.items.length;
  let typed; const corrected = new Promise((ok) => { typed = ok; });
  await page.route('**/upload/sign/**', async (r) => { await corrected; await r.continue(); });
  await op(page, 'edit', 2);
  row(base, 2).price = 9999; // from another device
  await page.setInputFiles('#edImg', path.join(REPO, 'img/og-1200.jpg'));
  await page.evaluate(() => ['#edSave', '#edCancel', '#edClose', '#edDelete'].forEach((s) => document.querySelector(s).click()));
  await page.fill('#edYear', '2026'); typed(); // a correction while the photo is on its way
  await said(page, 'Збережено');
  assert.match(row(base, 2).img, /1200x630/);
  assert.deepEqual({ ...row(base, 2), img: before.img }, { ...before, price: 9999, year: '2026' });
  assert.equal(base.db.items.length, works);
});

// ---------- breaks in the middle ----------
run('no connection is not the end of the session: the editor stays with the text in it', async (base) => {
  const page = await signIn(base);
  await op(page, 'edit', 1); await page.fill('#edDesc', 'Написане в метро');
  await page.route('**/auth/v1/user', (r) => r.abort());
  await page.click('#edSave'); await said(page, 'зв\'язку');
  assert.equal(await page.isVisible('#login'), false);
  await page.unroute('**/auth/v1/user');
  await page.click('#edSave'); await said(page, 'Збережено');
  assert.equal(row(base, 1).description, 'Написане в метро');
});

run('signed out in the middle: the login comes forward, the text waits behind it', async (base) => {
  const page = await signIn(base);
  await op(page, 'edit', 1); await page.fill('#edDesc', 'Написане до виходу');
  await page.route('**/auth/v1/user', (r) => r.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, json: { code: 'session_not_found', message: 'Session not found' } }));
  await page.click('#edSave'); await said(page, 'увійдіть');
  assert.deepEqual([await page.isVisible('#login'), await page.isVisible('#editor')], [true, false]);
  await page.unroute('**/auth/v1/user');
  await page.fill('#pass', 'right'); await page.click('#loginBtn');
  await page.waitForSelector('#editor', { state: 'visible' });
  await page.click('#edSave'); await said(page, 'Збережено');
  assert.equal(row(base, 1).description, 'Написане до виходу');
});

run('half of the published page is no page: no texts to edit, nothing to delete', async (base) => {
  orphan(base, id(1) + '/gone-10x10-full.webp');
  const page = await signIn(base, '?tools'), before = base.files.size, whole = base.read('index.html');
  fs.writeFileSync(path.join(base.dir, 'index.html'), whole.slice(0, whole.length * 0.6));
  assert.match(await cleanUp(page), /Помилка/);
  assert.equal(base.files.size, before);
  await tab(page, 'page');
  await until('an explanation', async () => /Не вдалося/.test(await page.textContent('#txtList')));
});

run('a work whose deletion fails keeps its photo', async (base) => {
  const page = await signIn(base);
  base.broken = (q) => q.method === 'DELETE' && /rest\/v1\/items/.test(q.url);
  await op(page, 'del', 1); await said(page, 'Помилка');
  assert.ok(row(base, 1));
  assert.deepEqual(lost(base), []);
});

run('a replaced photo stays in the storage: the pages of the works name it until the robot comes', async (base) => {
  const old = base.used().slice(0, 2), page = await signIn(base);
  await op(page, 'edit', 1); await page.setInputFiles('#edImg', path.join(REPO, 'img/og-1200.jpg')); await page.click('#edSave'); await said(page, 'Збережено');
  assert.match(row(base, 1).img, /1200x630/);
  assert.deepEqual(old.filter((f) => !base.files.has(f)), []);
});

run('what is being typed stays after a look into another tab', async (base) => {
  const page = await signIn(base);
  const back = async () => { await page.evaluate(() => load()); }; // the login service calls this on every return to the tab
  await tab(page, 'workshops'); await page.fill('#stWs', 'Недописаний текст');
  base.db.settings.push({ key: 'workshops_intro_en', value: 'Written on the computer' }); await back();
  assert.deepEqual([await page.inputValue('#stWs'), await page.inputValue('#stWsEn')], ['Недописаний текст', 'Written on the computer']);
  await tab(page, 'page'); await page.waitForSelector('#txtList .txt');
  await page.locator('#txtList .txt').nth(2).locator('[data-ua]').fill('Недописаний напис'); await back();
  await page.waitForSelector('#txtList .txt');
  assert.equal(await page.locator('#txtList .txt').nth(2).locator('[data-ua]').inputValue(), 'Недописаний напис');
  await tab(page, 'paintings'); await op(page, 'edit', 1); await page.fill('#edDesc', 'Недописаний опис'); await back();
  assert.equal(await page.inputValue('#edDesc'), 'Недописаний опис');
});

for (const table of ['items', 'halls']) run(`when the table ${table} does not come, the admin says so and does not look empty`, async (base) => {
  base.broken = (q) => q.url.includes('/rest/v1/' + table);
  const page = await open(browser, base.url + 'admin.html');
  await page.fill('#email', 'artist@example.com'); await page.fill('#pass', 'right'); await page.click('#loginBtn');
  await until('an explanation', async () => /не завантажи/i.test(await page.textContent('#list')));
  await tab(page, 'postcards');
  assert.doesNotMatch(await page.textContent('#list'), /порожньо/);
  base.broken = null;
  await page.click('#againBtn');
  await page.waitForSelector('#list .item');
});

run('a wrong password is refused', async (base) => {
  const page = await open(browser, base.url + 'admin.html');
  await page.fill('#email', 'artist@example.com'); await page.fill('#pass', 'wrong'); await page.click('#loginBtn');
  await until('the refusal', async () => /Неправильна/.test(await page.textContent('#loginErr')));
  assert.equal(await page.isVisible('#app'), false);
});

});

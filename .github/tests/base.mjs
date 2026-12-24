// A copy of the site on a local port and a make-believe Supabase behind it: tables, photos, login, live updates.
// Made-up rows, photos from img/. Nothing here touches the real base or the working folder.
//   const base = await start();      base.url: the site, base.db: the tables, base.files: the storage
//   await base.robot();              the pages and the snapshot, built by the real generator from these rows
//   base.live();                     tells the open pages that something has changed
//   base.delay = 500;                every answer comes later
//   base.hold = promise;             the tables answer only when it is kept
//   base.broken = (q) => /settings/.test(q.url);     such requests answer 500
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', md: 'text/markdown; charset=utf-8', xml: 'application/xml', svg: 'image/svg+xml',
  webp: 'image/webp', avif: 'image/avif', jpg: 'image/jpeg', png: 'image/png', woff2: 'font/woff2', wasm: 'application/wasm' };
const KEYS = { items: 'id', halls: 'id', settings: 'key' };
const PUBLIC = '/storage/v1/object/public/items/';
const HOUR = 36e5;

export const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

// ---------- the made-up catalogue ----------
// Sizes as they come from the artist, every status, awkward texts: quotes, tags, a closing script, template braces.
const PAINTINGS = [
  { title: 'Ранок', title_en: 'Morning', price: 2500, size: '40x40', tech: 'Олія', hall: 'Море', year: '2024', description: 'Перший опис.', pic: 'paint-01-w1100' },
  { title: 'Вечір', title_en: 'Evening', price: 4800, size: '100х40', tech: 'Акрил', hall: 'Море', pic: 'paint-02-w1100' },
  { title: 'Довга назва картини, яка не вміщається в один рядок навіть на широкому екрані', price: 7500, size: '60 х 60 см', hall: 'Море', description: 'Довгий опис. '.repeat(60).trim(), pic: 'paint-04-w1100' },
  { title: 'Продана', title_en: 'Sold one', price: 3000, size: '50*70', hall: 'Море', pic: 'paint-05-w1100', status: 'sold' },
  { title: 'У резерві', title_en: 'Reserved one', price: 3100, size: '50×70 cm', hall: 'Море', pic: 'paint-08-w1100', status: 'reserved' },
  { title: 'Ще одна з моря', price: 1200, size: '15х15', hall: 'Море', pic: 'paint-09-w1100' },
  { title: 'Без ціни', title_en: 'No price', price: 0, size: '', hall: 'Місто', pic: 'paint-03-w1100' },
  { title: '"Лапки" & <b>теги</b> </script> {{ x }}', price: 12500, size: '140x90', hall: 'Місто', description: '<img src=x onerror="window.hacked=1"> і {{ hacked }}', pic: 'paint-06-w1100' },
  { title: 'Без зали', title_en: 'No hall', price: 550, size: '15х15', hall: '', pic: 'paint-01-w1100' },
  { title: 'Прихована', price: 9900, size: '40x40', hall: 'Море', pic: 'paint-02-w1100', hidden: true }
];
export function catalogue(files, address) {
  const items = [], status = {};
  const photo = (folder, pic) => {
    const name = folder + '/old-1100x1100-', old = { file: path.join(REPO, 'img', pic + '.webp'), at: Date.now() - 48 * HOUR };
    files.set(name + 'full.webp', old); files.set(name + 'thumb.webp', old);
    return address + PUBLIC + name + 'full.webp';
  };
  const add = (n, pic, o) => items.push({
    id: id(n), cat: 'paintings', title: '', title_en: o.title || '', price: 0, size: '', size_en: o.size || '', tech: '', tech_en: o.tech || '', hall: '', hall_en: o.hall || '',
    description: '', description_en: o.description || '', year: '', img: photo(id(n), pic), sort_order: n, hidden: false, created_at: '2026-10-01T10:00:00Z', ...o
  });
  PAINTINGS.forEach(({ pic, status: st, ...o }, i) => { add(i + 1, pic, o); if (st) status[id(i + 1)] = st; });
  add(21, 'paint-03-w1100', { cat: 'postcards', title: 'Листівка', title_en: 'Postcard', price: 249, size: '10х15 см' });
  add(31, 'paint-06-w1100', { cat: 'boxes', title: 'Шопер', title_en: 'Tote bag', price: 650 });
  for (let n = 41; n < 51; n++) add(n, PAINTINGS[n % 8].pic, { cat: 'projects' });
  for (let n = 61; n < 66; n++) add(n, 'kate-01', { cat: 'workshops' });
  return {
    items,
    halls: [{ id: id(101), num: '|', name: 'Море', name_en: 'The Sea', note: 'Про море', note_en: 'About the sea', sort_order: 1 }, { id: id(102), num: '||', name: 'Місто', name_en: 'The City', note: '', note_en: '', sort_order: 2 }],
    settings: [['status', JSON.stringify(status)], ['texts', '{}'], ['etsy_url', ''], ['boxes_on', '1'], ['projects_intro', ''], ['workshops_intro', ''], ['about_img1', photo('page', 'kate-01')]].map(([key, value]) => ({ key, value }))
  };
}

// ---------- the servers ----------
export async function start({ robot = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ko-site-'));
  fs.cpSync(REPO, dir, { recursive: true, filter: (f) => !/^(\.git|node_modules|w|en\/w|z|en\/z|\.github\/(workflows|tests))$/.test(path.relative(REPO, f)) });
  // link previews are not what is checked here: a stand-in for sharp copies one ready picture
  fs.mkdirSync(path.join(dir, 'node_modules/sharp'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/sharp/package.json'), '{"name":"sharp","version":"0.0.0","type":"module","main":"index.js"}');
  fs.writeFileSync(path.join(dir, 'node_modules/sharp/index.js'), `import fs from 'node:fs/promises';
const pic = { metadata: async () => ({ width: 1100, height: 1100 }), toBuffer: async () => Buffer.alloc(0), toFile: (f) => fs.copyFile(${JSON.stringify(path.join(REPO, 'img/og-1200.jpg'))}, f) };
for (const k of ['resize', 'removeAlpha', 'composite', 'jpeg']) pic[k] = () => pic;
export default () => pic;\n`);

  const base = { dir, files: new Map(), broken: null, delay: 0, hold: null, sockets: new Set() };
  const servers = [http.createServer((q, r) => site(base, q, r)), http.createServer((q, r) => supabase(base, q, r).catch((e) => { r.writeHead(500); r.end(String(e.stack)); }))];
  servers[1].on('upgrade', (q, s) => socket(base, q, s));
  for (const s of servers) await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  base.url = `http://127.0.0.1:${servers[0].address().port}/`;
  base.api = `http://127.0.0.1:${servers[1].address().port}`;
  base.db = catalogue(base.files, base.api);
  fs.writeFileSync(path.join(dir, 'supabase-config.js'), `window.SUPABASE_CONFIG = { url: "${base.api}", anonKey: "anon" };\n`);
  base.robot = (env) => run(process.execPath, ['.github/scripts/work-previews.mjs'], { cwd: dir, env: { ...process.env, ...env } });
  base.read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  base.snapshot = () => JSON.parse(base.read('index.html').match(/id="ko-snapshot">([\s\S]*?)<\/script>/)[1]);
  base.setting = (key) => (base.db.settings.find((s) => s.key === key) || {}).value;
  base.used = () => [...base.db.items.map((i) => i.img), ...base.db.settings.map((s) => s.value)].flatMap((v) => { const i = String(v).indexOf(PUBLIC); return i < 0 ? [] : [v.slice(i + PUBLIC.length), v.slice(i + PUBLIC.length).replace('-full.', '-thumb.')]; });
  base.live = () => base.sockets.forEach((s) => s.write(frame(JSON.stringify({ topic: 'realtime:items-live', event: 'postgres_changes', payload: {}, ref: null }))));
  base.stop = async () => {
    base.sockets.forEach((s) => s.destroy());
    await Promise.all(servers.map((s) => new Promise((ok) => { s.close(ok); s.closeAllConnections(); })));
    fs.rmSync(dir, { recursive: true, force: true });
  };
  if (robot) {
    const r = await base.robot({ FORCE: 'true' }); // the copy still holds the real catalogue
    if (r.code) { await base.stop(); throw new Error('the robot failed on the made-up base:\n' + r.out); }
  }
  return base;
}

export function run(cmd, args, opt) {
  return new Promise((ok) => {
    const p = spawn(cmd, args, opt); let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => ok({ code, out }));
  });
}

// GitHub Pages: a missing path answers 404 with the page 404.html
function site(base, q, r) {
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  let f = path.join(base.dir, path.normalize(p)), code = 200;
  if (!f.startsWith(base.dir + path.sep) || /\/(node_modules|\.github)\//.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { f = path.join(base.dir, '404.html'); code = 404; }
  r.writeHead(code, { 'content-type': TYPES[path.extname(f).slice(1)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  r.end(fs.readFileSync(f));
}

const token = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: id(1), role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }), 'sig'].map((s) => Buffer.from(s).toString('base64url')).join('.');
const user = { id: id(1), aud: 'authenticated', role: 'authenticated', email: 'artist@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

async function supabase(base, q, r) {
  const u = new URL(q.url, base.api), p = decodeURIComponent(u.pathname), parts = [];
  const send = (code, o, more) => { r.writeHead(code, { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'content-type': TYPES.json, ...more }); r.end(o === undefined ? undefined : JSON.stringify(o)); };
  if (q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': q.headers['access-control-request-headers'] || '*', 'access-control-allow-methods': '*', 'access-control-max-age': '600' }); return r.end(); }
  for await (const c of q) parts.push(c);
  const body = Buffer.concat(parts), signedIn = /^Bearer ey/.test(q.headers.authorization || '');
  if (base.delay) await new Promise((ok) => setTimeout(ok, base.delay));
  if (base.hold && p.startsWith('/rest/')) await base.hold;
  if (base.broken && base.broken(q)) return send(500, { message: 'made-up break' });

  if (p === '/auth/v1/token') return /right/.test(body) || /refresh/.test(u.search) ? send(200, { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user }) : send(400, { message: 'wrong password' });
  if (p === '/auth/v1/user') return signedIn ? send(200, user) : send(401, { message: 'not signed in' });
  if (p.startsWith('/auth/')) return send(204);

  if (p.startsWith(PUBLIC)) {
    const f = base.files.get(p.slice(PUBLIC.length));
    if (!f) return send(400, { error: 'not_found' });
    r.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': TYPES[p.split('.').pop()], 'cache-control': 'max-age=31536000' });
    return r.end(f.body || fs.readFileSync(f.file));
  }
  const sign = '/storage/v1/object/upload/sign/items/';
  if (p.startsWith(sign)) {
    const name = p.slice(sign.length);
    if (q.method === 'POST') return signedIn ? send(200, { url: `/object/upload/sign/items/${name}?token=t` }) : send(403, { message: 'not signed in' });
    base.files.set(name, { body, at: Date.now() });
    return send(200, { Key: 'items/' + name });
  }
  if (p === '/storage/v1/object/list/items') {
    const { prefix = '', limit = 100, offset = 0 } = JSON.parse(body), list = new Map();
    for (const [name, f] of base.files) {
      if (prefix && !name.startsWith(prefix + '/')) continue;
      const rest = prefix ? name.slice(prefix.length + 1) : name, i = rest.indexOf('/'), at = new Date(f.at).toISOString();
      list.set(i > 0 ? rest.slice(0, i) : rest, i > 0 ? { name: rest.slice(0, i), id: null, created_at: null, metadata: null } : { name: rest, id: name, created_at: at, updated_at: at, metadata: { size: f.body ? f.body.length : fs.statSync(f.file).size } });
    }
    return send(200, [...list.values()].slice(offset, offset + limit));
  }
  if (p === '/storage/v1/object/items' && q.method === 'DELETE') {
    const gone = signedIn ? JSON.parse(body).prefixes.filter((name) => base.files.delete(name)) : [];
    return send(200, gone.map((name) => ({ name })));
  }

  const t = (p.match(/^\/rest\/v1\/(items|halls|settings)$/) || [])[1];
  if (!t) return send(404, { message: 'unknown address ' + p });
  const where = [...u.searchParams].filter(([k]) => !/^(select|order|on_conflict|columns|limit|offset)$/.test(k));
  const hit = (x) => where.every(([k, v]) => v.startsWith('eq.') ? String(x[k]) === v.slice(3) : (() => { throw new Error('filter ' + v); })());
  const cols = u.searchParams.get('select'), pick = (x) => (!cols || cols === '*' ? x : Object.fromEntries(cols.split(',').map((k) => [k, x[k]])));
  const all = /count=exact/.test(q.headers.prefer || '');
  if (q.method === 'GET') {
    const l = base.db[t].filter(hit).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    return send(200, l.map(pick), all ? { 'content-range': `0-${Math.max(0, l.length - 1)}/${l.length}` } : {});
  }
  if (!signedIn) return send(401, { message: 'not signed in' });
  const back = /return=representation/.test(q.headers.prefer || '');
  if (q.method === 'DELETE') { const l = base.db[t].filter(hit); base.db[t] = base.db[t].filter((x) => !hit(x)); return back ? send(200, l.map(pick)) : send(204); }
  const values = [].concat(JSON.parse(body));
  if (q.method === 'PATCH') { const l = base.db[t].filter(hit); l.forEach((x) => Object.assign(x, values[0])); return back ? send(200, l.map(pick)) : send(204); }
  values.forEach((v) => { const old = base.db[t].find((x) => x[KEYS[t]] === v[KEYS[t]]); if (old) Object.assign(old, v); else base.db[t].push(t === 'items' ? { created_at: new Date().toISOString(), ...v } : v); });
  return back ? send(201, values) : send(201);
}

// ---------- live updates: a websocket that says «something changed» ----------
function frame(text) {
  const b = Buffer.from(text), n = b.length;
  return Buffer.concat([n < 126 ? Buffer.from([0x81, n]) : Buffer.from([0x81, 126, n >> 8, n & 255]), b]);
}
function socket(base, q, s) {
  const accept = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  base.sockets.add(s); s.on('close', () => base.sockets.delete(s)); s.on('error', () => {});
}

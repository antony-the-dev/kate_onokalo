// A copy of the base and its photos outside Supabase, and the way back.
//
//   node .github/scripts/backup.mjs
// writes ./backup, a folder that is not there yet: data.json (the three tables as they are, hidden works too;
// `files` and `missing` list the photos) and files/ (every photo the rows name, under its name in the bucket).
// It only reads. .github/workflows/backup.yml runs it after the robot and keeps the folder as an artifact of that
// run. GitHub throws an artifact away after 30 days, so an unchanged base is copied again when a third of that has
// passed. A changed base waits until the last copy is two days old: a private repository has 500 MB for all copies.
// Half a copy would pass for a whole one: nothing is kept when a table or a photo does not come, or when
// many photos are gone at once.
//
//   node .github/scripts/backup.mjs restore <folder of a copy> [--write] [--overwrite]
// puts back the rows the base has lost and the photos that no longer open there. What the base has stays and nothing
// is deleted; without --write it only says what it would do. --overwrite: the rows of the copy also replace the rows
// that differ in the base (a base spoiled, not emptied). Writing asks for the login of the admin panel (or takes
// ADMIN_EMAIL and ADMIN_PASSWORD; SUPABASE_SERVICE_KEY works instead), the requests are those of admin.html.
// A new Supabase project: put its address and key into supabase-config.js first, the rows will name their photos there.
import fs from 'node:fs/promises';
import { rmSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import readline from 'node:readline/promises';
import { Writable } from 'node:stream';

const ROOT = process.cwd();
const PUBLIC = '/storage/v1/object/public/items/';
const KEYS = { items: 'id', halls: 'id', settings: 'key' };
const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', avif: 'image/avif' };

let half = null; // the folder of a copy that is not whole yet
const stop = (why) => { if (half) rmSync(half, { recursive: true, force: true }); console.error('::error::' + why); process.exit(1); }; // a red run: GitHub writes a letter
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// a name from the base never leads out of the folder, and has no character that GitHub refuses in an artifact
const inside = (dir, name) => (!/[<>:"|?*\\\x00-\x1f]/.test(name) && name.split('/').every((p) => p && p !== '.' && p !== '..') ? path.join(dir, name) : null);
const each = async (list, work) => { let i = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (i < list.length) await work(list[i++]); })); };
const count = (t) => Object.keys(KEYS).map((k) => `${k} ${t[k].length}`).join(', ');
// a line for the owner on the page of the run
const tell = async (text) => { if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, text + '\n'); };

const cfg = await fs.readFile(path.join(ROOT, 'supabase-config.js'), 'utf8').catch(() => '');
const url = (cfg.match(/url:\s*["']([^"']+)/) || [])[1], key = (cfg.match(/anonKey:\s*["']([^"']+)/) || [])[1];
if (!url || !key) stop('Supabase is not configured in supabase-config.js (run it in the folder of the site)');
const address = (name) => url + PUBLIC + name.split('/').map(encodeURIComponent).join('/');

// What an address answers. A short break gets two more tries; with `gone`, «there is no such file» is an answer too: null.
async function answer(where, read, { gone = false, method = 'GET' } = {}) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(where, { method, headers: { apikey: key }, signal: AbortSignal.timeout(60000) });
      if (gone && (r.status === 400 || r.status === 404)) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await read(r);
    } catch (e) {
      if (n === 3) stop(`${where.split('?')[0]} does not come: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, n * (process.env.RETRY_MS || 5000)));
    }
  }
}
// Whether a photo is in the storage now. Asked with HEAD, which the storage answers itself: a GET may come from the
// CDN, and it keeps a deleted photo for a while.
const opens = (name) => answer(address(name), () => true, { gone: true, method: 'HEAD' });

// Every row, in the order of its key and with its columns in order: the same base always gives the same text.
async function tables() {
  const t = {};
  for (const [name, k] of Object.entries(KEYS)) {
    const rows = [];
    for (let page = null; !page || page.length === 1000;) {
      page = await answer(`${url}/rest/v1/${name}?select=*&order=${k}.asc&limit=1000&offset=${rows.length}`, (r) => r.json());
      if (!Array.isArray(page)) stop(`${name} does not come as rows`);
      rows.push(...page);
      if (new Set(rows.map((row) => String(row[k]))).size !== rows.length) stop(`${name} comes with the same row twice`);
    }
    t[name] = rows.sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1)).map((row) => Object.fromEntries(Object.keys(row).sort().map((c) => [c, row[c]])));
  }
  return t;
}

// The photos of this base that the rows name, each with its small twin (thumbOf of the site).
function photos(t) {
  const names = new Set(), re = new RegExp((url + PUBLIC).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^"\\\\\\s?#]+)', 'g');
  for (const [, raw] of JSON.stringify(t).matchAll(re)) {
    let name = raw;
    try { name = decodeURIComponent(raw); } catch { /* kept as it is written */ }
    names.add(name);
    if (/-full\.(webp|jpe?g)$/i.test(name)) names.add(name.replace(/-full(\.\w+)$/i, '-thumb$1'));
  }
  return [...names].sort();
}

// The copy that makes a new one needless: any of the last two days, or one of this very base that GitHub will keep for
// two thirds of its time yet. Without GitHub around there is none.
async function lastCopy(mark) {
  const { GITHUB_API_URL: api, GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
  if (!api || !repo || !token) return null;
  try {
    for (let page = 1; page <= 10; page++) {
      const r = await fetch(`${api}/repos/${repo}/actions/artifacts?per_page=100&page=${page}`, { headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = (await r.json()).artifacts || [], now = Date.now();
      const own = list.filter((a) => !a.expired && a.name.startsWith('backup-'));
      const hit = own.find((a) => a.name.endsWith('-' + mark) && (Date.parse(a.expires_at) - now) * 3 > (Date.parse(a.expires_at) - Date.parse(a.created_at)) * 2) || own.find((a) => now - Date.parse(a.created_at) < 2 * 864e5 - 36e5);
      if (hit || list.length < 100) return hit || null;
    }
  } catch (e) {
    console.log(`::warning::GitHub does not show its copies (${e.message}): a new one is made.`);
  }
  return null;
}

async function copy() {
  const out = path.resolve(process.env.OUT || 'backup'), trial = process.env.TRIAL === 'true'; // a trial: a run of a branch, kept for three days
  if (await fs.stat(out).then(() => true, () => false)) stop(`${out} is already there. Nothing is written over it`);
  const t = await tables(), mark = sha(JSON.stringify(t)).slice(0, 10);
  if (!t.items.length) stop('The base has no works. No copy is made');
  const old = trial || process.env.FORCE === 'true' ? null : await lastCopy(mark);
  if (old) {
    const run = old.workflow_run && process.env.GITHUB_SERVER_URL ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${old.workflow_run.id}` : '';
    const same = old.name.endsWith('-' + mark);
    await tell(`${same ? 'База не змінилась, нова копія не потрібна' : 'База змінилась, нова копія буде, коли останній мине два дні'}. Остання: ${run ? `[${old.name}](${run})` : old.name}.`);
    return console.log(`${same ? 'The base is the one of' : 'The base has changed, but less than two days ago there was'} the copy ${old.name}${run && ' (' + run + ')'}: no new copy.`);
  }

  half = out;
  await fs.mkdir(path.join(out, 'files'), { recursive: true });
  const names = photos(t), files = [], missing = [];
  await each(names, async (name) => {
    const f = inside(path.join(out, 'files'), name), b = f && await answer(address(name), async (r) => Buffer.from(await r.arrayBuffer()), { gone: true });
    if (!b || !b.length) return missing.push(name);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, b);
    files.push({ name, bytes: b.length, sha256: sha(b) });
  });
  if (missing.length > Math.max(3, names.length / 5)) stop(`${missing.length} of ${names.length} photos are not in the storage. No copy is made`);
  for (const name of missing.sort()) console.log('::warning::Not in the storage: ' + name);

  const made = new Date().toISOString(), name = `${trial ? 'try' : 'backup'}-${made.slice(0, 10)}-${mark}`;
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  await fs.writeFile(path.join(out, 'README.txt'), `Копія бази й фото сайту від ${made.slice(0, 10)}: ${url}\ndata.json: таблиці items, halls, settings і перелік фото. files/: самі фото під іменами зі сховища.\nЯк повернути в базу: ДОКУМЕНТАЦІЯ.md у репозиторії сайту, «Копія бази й фото».\n`);
  await fs.writeFile(path.join(out, 'data.json'), JSON.stringify({ made, base: url, mark, tables: t, files, missing }, null, 1) + '\n'); // written last: with it the copy is whole
  half = null;
  const days = trial ? 3 : 30, mb = (files.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1);
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `name=${name}\ndays=${days}\n`);
  await tell(`Копія ${name}: записів ${Object.values(t).reduce((n, l) => n + l.length, 0)}, фото ${files.length}, ${mb} МБ. Лежить на цій сторінці в Artifacts, ${days} днів.` + (missing.length ? ` У сховищі немає фото: ${missing.length}, їх названо в журналі.` : ''));
  console.log(`${name}: ${count(t)}; ${files.length} photos, ${mb} MB` + (missing.length ? `; not in the storage: ${missing.length}` : ''));
}

// A line typed by hand; a password is not shown. Nobody at the keyboard: an empty one.
async function typed(label, hidden) {
  if (!process.stdin.isTTY) return '';
  const rl = readline.createInterface({ input: process.stdin, output: hidden ? new Writable({ write: (c, e, done) => done() }) : process.stdout, terminal: true });
  if (hidden) process.stdout.write(label);
  const text = await rl.question(hidden ? '' : label);
  rl.close();
  if (hidden) process.stdout.write('\n');
  return text.trim();
}

// The library of the admin panel, signed in.
async function signedIn() {
  const { createClient } = vm.runInThisContext(await fs.readFile(path.join(ROOT, 'vendor/supabase.js'), 'utf8') + '\n;supabase');
  const service = process.env.SUPABASE_SERVICE_KEY, sb = createClient(url, service || key, { auth: { persistSession: false, autoRefreshToken: false } });
  if (service) return sb;
  const email = process.env.ADMIN_EMAIL || await typed('E-mail of the admin panel: '), password = process.env.ADMIN_PASSWORD || await typed('Its password (not shown): ', true);
  if (!email || !password) stop('Writing needs the login of the admin panel. Nothing is written');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) stop(`The login is not accepted: ${error.message}. Nothing is written`);
  return sb;
}

async function restore(dir, flags) {
  const write = flags.includes('--write'), over = flags.includes('--overwrite');
  const copy = await fs.readFile(path.join(dir, 'data.json'), 'utf8').then(JSON.parse).catch(() => stop(`${dir} is not a copy: it has no data.json`));
  const theirs = JSON.parse(JSON.stringify(copy.tables).split(copy.base + PUBLIC).join(url + PUBLIC)), ours = await tables(); // in another base the rows name their photos there
  const rows = {}, after = {};
  for (const [t, k] of Object.entries(KEYS)) {
    const have = new Map(ours[t].map((r) => [String(r[k]), JSON.stringify(r)]));
    rows[t] = theirs[t].filter((r) => (over ? have.get(String(r[k])) !== JSON.stringify(r) : !have.has(String(r[k]))));
    const put = new Set(rows[t].map((r) => String(r[k])));
    after[t] = [...ours[t].filter((r) => !put.has(String(r[k]))), ...rows[t]];
  }
  // the photos the base will name and that are not in its storage: the copy has them, or nobody has
  const kept = new Map(copy.files.map((f) => [f.name, f])), lost = [], nowhere = [];
  await each(photos(after), async (name) => { if (!(await opens(name))) (kept.has(name) ? lost : nowhere).push(name); });
  const n = Object.values(rows).reduce((sum, l) => sum + l.length, 0);
  console.log(`${write ? 'Putting back' : 'Would put back'}: ${n} rows (${count(rows)}), ${lost.length} photos.` + (write ? '' : ' Nothing is written without --write.'));
  for (const [t, k] of Object.entries(KEYS)) for (const r of rows[t]) console.log(`  ${t} ${r[k]}` + (t === 'settings' ? '' : ` «${r.title || r.name || r.cat || ''}»`));
  for (const name of lost.sort()) console.log('  photo ' + name);
  for (const name of nowhere.sort()) console.log('::warning::Neither the base nor the copy has the photo ' + name);
  if (!write || !(n + lost.length)) return;

  const bodies = new Map(); // read before anything is written: a damaged copy changes nothing
  for (const name of lost) {
    const f = inside(path.join(dir, 'files'), name), b = f && await fs.readFile(f).catch(() => null);
    if (!b || sha(b) !== kept.get(name).sha256) stop(`The copy is damaged: ${name}. Nothing is written`);
    bodies.set(name, b);
  }
  const sb = await signedIn();
  for (const [name, body] of bodies) { // photos first: a row never names a photo that is not there yet
    const signed = await sb.storage.from('items').createSignedUploadUrl(name);
    if (signed.error) stop(`${name}: ${signed.error.message}`);
    const r = await fetch(signed.data.signedUrl, { method: 'PUT', headers: { 'Content-Type': TYPES[name.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'max-age=31536000' }, body });
    if (!r.ok) stop(`${name}: HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`);
  }
  for (const [t, k] of Object.entries(KEYS)) {
    if (!rows[t].length) continue;
    const { error } = over ? await sb.from(t).upsert(rows[t], { onConflict: k }) : await sb.from(t).insert(rows[t]);
    if (error) stop(`${t}: ${error.message}`);
  }
  // a base that refuses a row or a file does not always say so: read what it has now
  const now = await tables();
  for (const [t, k] of Object.entries(KEYS)) {
    const got = new Map(now[t].map((r) => [String(r[k]), r]));
    const bad = rows[t].filter((r) => { const g = got.get(String(r[k])); return !g || Object.keys(r).some((c) => JSON.stringify(r[c]) !== JSON.stringify(g[c])); });
    if (bad.length) stop(`${t}: ${bad.length} rows are not in the base as the copy has them: ${bad.map((r) => r[k]).join(', ')}`);
  }
  for (const name of bodies.keys()) if (!(await opens(name))) stop(`${name} is still not in the storage`);
  console.log('Done: the base has them.');
}

const [what, dir, ...flags] = process.argv.slice(2);
if (!what) await copy();
else if (what === 'restore' && dir && flags.every((f) => f === '--write' || f === '--overwrite')) await restore(path.resolve(dir), flags);
else stop('node .github/scripts/backup.mjs [restore <folder of a copy> [--write] [--overwrite]]');
process.exit(0);

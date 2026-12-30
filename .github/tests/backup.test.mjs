// The copy of the base (backup.mjs) on a make-believe base: it holds everything, half a copy is never kept, and what
// the base has lost goes back from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { start, run, id } from './base.mjs';

const PUBLIC = '/storage/v1/object/public/items/';
const LOGIN = { ADMIN_EMAIL: 'artist@example.com', ADMIN_PASSWORD: 'right' };
// GitHub's own variables of the run that checks must not reach the script
const QUIET = { GITHUB_TOKEN: '', GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '', FORCE: '', TRIAL: '', OUT: '', RETRY_MS: '1', SUPABASE_SERVICE_KEY: '', ADMIN_EMAIL: '', ADMIN_PASSWORD: '' };
const script = (base, args = [], env = {}) => run(process.execPath, ['.github/scripts/backup.mjs', ...args], { cwd: base.dir, env: { ...process.env, ...QUIET, ...env } });
// a new copy, in the place of the one made before
const copy = (base, env) => { fs.rmSync(path.join(base.dir, 'backup'), { recursive: true, force: true }); return script(base, [], env); };
const made = (base) => fs.existsSync(path.join(base.dir, 'backup/data.json'));
const data = (base) => JSON.parse(base.read('backup/data.json'));
const bytes = (f) => f.body || fs.readFileSync(f.file);
const byKey = (rows, k) => [...rows].sort((a, b) => (String(a[k]) < String(b[k]) ? -1 : 1));
const tables = (db) => JSON.parse(JSON.stringify({ items: byKey(db.items, 'id'), halls: byKey(db.halls, 'id'), settings: byKey(db.settings, 'key') }));
// the base as it is now; the answer puts it back
const keep = (base) => {
  const db = JSON.stringify(base.db), files = new Map(base.files);
  return () => { base.db = JSON.parse(db); base.files.clear(); for (const [name, f] of files) base.files.set(name, f); base.broken = null; };
};

test('the copy of the base', async (t) => {
  const base = await start({ robot: false });
  t.after(() => base.stop());

  await t.test('holds every row, the hidden works too, and every photo with its small twin', async () => {
    const out = path.join(base.dir, 'out.txt'), r = await copy(base, { GITHUB_OUTPUT: out });
    assert.equal(r.code, 0, r.out);
    const d = data(base), names = [...new Set(base.used())].sort();
    assert.deepEqual(d.tables, tables(base.db));
    assert.ok(d.tables.items.some((i) => i.hidden));
    assert.deepEqual(d.files.map((f) => f.name), names);
    for (const name of names) assert.ok(fs.readFileSync(path.join(base.dir, 'backup/files', name)).equals(bytes(base.files.get(name))), name);
    assert.deepEqual(d.missing, []);
    assert.match(fs.readFileSync(out, 'utf8'), new RegExp(`^name=backup-\\d{4}-\\d\\d-\\d\\d-${d.mark}\\ndays=30\\n$`));
  });

  await t.test('never writes over a folder that is already there', async () => {
    const before = base.read('backup/data.json'), r = await script(base);
    assert.equal(r.code, 1, r.out);
    assert.equal(base.read('backup/data.json'), before);
    assert.ok(fs.existsSync(path.join(base.dir, 'backup/files', id(1))));
  });

  // half a copy would pass for a whole one
  for (const [what, spoil] of Object.entries({
    'a table does not come': () => { base.broken = (q) => /rest\/v1\/halls/.test(q.url); },
    'a photo does not come': () => { base.broken = (q) => q.url.includes(id(3) + '/old-1100x1100-thumb'); },
    'the base says there are no works': () => { base.db.items = []; },
    'most of the photos are gone': () => { for (const name of [...base.files.keys()].slice(8)) base.files.delete(name); }
  })) {
    await t.test('is not kept when ' + what, async () => {
      const back = keep(base);
      spoil();
      const r = await copy(base);
      back();
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /::error::/);
      assert.ok(!fs.existsSync(path.join(base.dir, 'backup')), 'a part of a copy is left');
    });
  }

  await t.test('names a photo that is no longer in the storage and is made all the same', async () => {
    const back = keep(base), name = id(2) + '/old-1100x1100-thumb.webp';
    base.files.delete(name);
    const r = await copy(base);
    back();
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(data(base).missing, [name]);
    assert.match(r.out, /::warning::Not in the storage/);
  });

  await t.test('does not follow a name that leads out of its folder, nor takes one that GitHub refuses', async () => {
    const back = keep(base), out = `x/../../items/${id(1)}/old-1100x1100-full.webp`, odd = id(2) + '/a:b-full.webp'; // both addresses open
    base.db.items.push({ ...base.db.items[0], id: id(990), img: base.api + PUBLIC + out.replaceAll('../', '..%2F') }, { ...base.db.items[0], id: id(991), img: base.api + PUBLIC + odd.replace(':', '%3A') });
    base.files.set(odd, base.files.get(id(2) + '/old-1100x1100-full.webp'));
    const r = await copy(base);
    back();
    assert.equal(r.code, 0, r.out);
    for (const name of [out, odd]) assert.ok(data(base).missing.includes(name), name);
    assert.deepEqual(fs.readdirSync(path.join(base.dir, 'backup')).sort(), ['README.txt', 'data.json', 'files']);
    assert.ok(!fs.existsSync(path.join(base.dir, 'backup/files/x')));
    assert.deepEqual(fs.readdirSync(path.join(base.dir, 'backup/files', id(2))).sort(), ['old-1100x1100-full.webp', 'old-1100x1100-thumb.webp']);
  });

  await t.test('is made again for an unchanged base only when a third of its time has passed', async () => {
    assert.equal((await copy(base)).code, 0);
    const { mark } = data(base), DAY = 864e5, out = path.join(base.dir, 'out.txt'), page = path.join(base.dir, 'page.md');
    const copyOf = (name, age, more) => ({ name, expired: false, workflow_run: { id: 777 }, created_at: new Date(Date.now() - age * DAY).toISOString(), expires_at: new Date(Date.now() + (30 - age) * DAY).toISOString(), ...more });
    let list = [];
    const github = http.createServer((q, r) => { r.writeHead(list ? 200 : 500, { 'content-type': 'application/json' }); r.end(JSON.stringify({ artifacts: list || [] })); });
    await new Promise((ok) => github.listen(0, '127.0.0.1', ok));
    const env = { GITHUB_API_URL: `http://127.0.0.1:${github.address().port}`, GITHUB_REPOSITORY: 'owner/site', GITHUB_SERVER_URL: 'https://github.example', GITHUB_TOKEN: 'token', GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: page };
    const again = async (copies, more) => {
      list = copies;
      for (const f of [out, page]) fs.rmSync(f, { force: true });
      const r = await copy(base, { ...env, ...more });
      assert.equal(r.code, 0, r.out);
      return made(base);
    };
    try {
      assert.equal(await again([copyOf('github-pages', 0), copyOf(`backup-2026-12-20-${mark}`, 5)]), false, 'a copy of five days ago is enough');
      assert.ok(!fs.existsSync(out), 'nothing to keep is named');
      assert.ok(fs.readFileSync(page, 'utf8').includes(`[backup-2026-12-20-${mark}](https://github.example/owner/site/actions/runs/777)`), 'the page of the run leads to the copy');
      assert.equal(await again([copyOf(`backup-2026-12-08-${mark}`, 12)]), true, 'more than ten days have passed');
      assert.equal(await again([copyOf(`backup-2026-12-20-${mark}`, 5, { expired: true })]), true, 'GitHub has thrown it away');
      assert.equal(await again([copyOf(`backup-2026-12-20-${mark}`, 5, { expires_at: new Date(Date.now() + 2 * DAY).toISOString() })]), true, 'GitHub will soon throw it away');
      assert.equal(await again([copyOf('backup-2026-12-20-0000000000', 5)]), true, 'the base has changed');
      assert.equal(await again([copyOf('backup-2026-12-20-0000000000', 1)]), false, 'the base has changed, but there is a copy of yesterday');
      assert.match(fs.readFileSync(page, 'utf8'), /^База змінилась/);
      assert.equal(await again([copyOf('backup-2026-12-20-0000000000', 1, { expired: true })]), true, 'the copy of yesterday is gone');
      assert.equal(await again([copyOf(`try-2026-12-20-${mark}`, 1)]), true, 'a trial of a branch is not a copy');
      assert.equal(await again([copyOf(`backup-2026-12-20-${mark}`, 5)], { FORCE: 'true' }), true, 'asked for by hand');
      assert.equal(await again(null), true, 'GitHub does not answer');
      assert.equal(await again([copyOf(`backup-2026-12-20-${mark}`, 5)], { TRIAL: 'true' }), true, 'a trial is always made');
      assert.match(fs.readFileSync(out, 'utf8'), new RegExp(`^name=try-\\d{4}-\\d\\d-\\d\\d-${mark}\\ndays=3\\n$`));
      assert.match(fs.readFileSync(page, 'utf8'), new RegExp(`^Копія try-[\\d-]+-${mark}: записів 36, фото 56, `));
    } finally {
      github.close(); github.closeAllConnections();
    }
  });

  await t.test('gives back what the base has lost and leaves what it has', async () => {
    assert.equal((await copy(base)).code, 0);
    const before = tables(base.db), files = new Map(base.files), gone = [id(1), id(41)];
    base.db.items = base.db.items.filter((i) => !gone.includes(i.id));
    for (const name of [...base.files.keys()]) if (gone.some((g) => name.startsWith(g + '/'))) base.files.delete(name);
    base.db.halls.pop();
    base.db.settings = base.db.settings.filter((s) => s.key !== 'status');
    base.db.items.find((i) => i.id === id(2)).title = 'Названо заново'; // newer than the copy
    base.files.delete(id(3) + '/old-1100x1100-full.webp');              // a photo lost, its row is there
    const lost = tables(base.db), n = base.files.size, untouched = () => { assert.deepEqual(tables(base.db), lost); assert.equal(base.files.size, n); };

    let r = await script(base, ['restore', 'backup']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Would put back: 4 rows \(items 2, halls 1, settings 1\), 5 photos\./);
    assert.ok(r.out.includes(`  items ${id(1)} «Ранок»`) && r.out.includes(`  photo ${id(3)}/old-1100x1100-full.webp`), r.out);
    untouched();
    r = await script(base, ['restore', 'backup', '--wirte']);
    assert.equal(r.code, 1, 'a mistyped word is taken for a known one');
    r = await script(base, ['restore', 'backup', '--write']);
    assert.equal(r.code, 1, 'written without a login');
    untouched();
    r = await script(base, ['restore', 'backup', '--write'], { ...LOGIN, ADMIN_PASSWORD: 'wrong' });
    assert.equal(r.code, 1, 'written with a wrong password');
    untouched();
    const damaged = path.join(base.dir, 'backup/files', id(1), 'old-1100x1100-full.webp'), whole = fs.readFileSync(damaged);
    fs.writeFileSync(damaged, whole.subarray(0, 100));
    r = await script(base, ['restore', 'backup', '--write'], LOGIN);
    fs.writeFileSync(damaged, whole);
    assert.equal(r.code, 1, 'written from a damaged copy');
    untouched();

    r = await script(base, ['restore', 'backup', '--write'], LOGIN);
    assert.equal(r.code, 0, r.out);
    const newer = JSON.parse(JSON.stringify(before));
    newer.items.find((i) => i.id === id(2)).title = 'Названо заново';
    assert.deepEqual(tables(base.db), newer);
    assert.deepEqual([...base.files.keys()].sort(), [...files.keys()].sort());
    for (const [name, f] of files) assert.ok(bytes(base.files.get(name)).equals(bytes(f)), name);

    r = await script(base, ['restore', 'backup', '--write'], LOGIN);
    assert.match(r.out, /Putting back: 0 rows .*, 0 photos\./, 'the second time there is nothing to give back');
    r = await script(base, ['restore', 'backup', '--overwrite']);
    assert.match(r.out, /Would put back: 1 rows \(items 1, halls 0, settings 0\), 0 photos\./, 'only the row that differs');
    r = await script(base, ['restore', 'backup', '--write', '--overwrite'], LOGIN);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(tables(base.db), before, 'asked to: the rows of the copy replace the newer ones');
  });

  await t.test('says so when the base does not take what is written', async () => {
    const back = keep(base), row = base.db.items.find((i) => i.id === id(5));
    base.db.items = base.db.items.filter((i) => i !== row);
    base.db.items.push = () => 0; // a base that answers «done» and keeps nothing
    const r = await script(base, ['restore', 'backup', '--write'], LOGIN);
    back();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`items: 1 rows are not in the base as the copy has them: ${id(5)}`));
  });

  await t.test('names a photo that neither the base nor the copy has', async () => {
    const back = keep(base);
    base.db.items.push({ ...base.db.items[0], id: id(991), img: base.api + PUBLIC + id(991) + '/new-10x10-full.webp' });
    const r = await script(base, ['restore', 'backup']);
    back();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Would put back: 0 rows .*, 0 photos\./);
    assert.match(r.out, new RegExp(`::warning::Neither the base nor the copy has the photo ${id(991)}/new-10x10-full\\.webp`));
  });
});

test('a copy goes into another base, the rows name their photos there', async (t) => {
  const from = await start({ robot: false }), to = await start({ robot: false });
  t.after(() => Promise.all([from.stop(), to.stop()]));
  assert.equal((await copy(from)).code, 0);
  to.db = { items: [], halls: [], settings: [] };
  to.files.clear();
  const r = await script(to, ['restore', path.join(from.dir, 'backup'), '--write'], { SUPABASE_SERVICE_KEY: 'ey.service' });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(tables(to.db), JSON.parse(JSON.stringify(tables(from.db)).split(from.api).join(to.api)));
  assert.deepEqual([...to.files.keys()].sort(), [...new Set(from.used())].sort());
  for (const [name, f] of to.files) assert.ok(bytes(f).equals(bytes(from.files.get(name))), name);
});

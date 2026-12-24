// Pages and data for search engines and link previews: crawlers get plain HTML, while the site itself is drawn by JS.
// Run by .github/workflows/work-previews.yml (needs `sharp`); nothing is rewritten when nothing changed. Writes:
//  · w/<id>.html, en/w/<id>.html — a page for every visible painting (JSON-LD, Open Graph, hreflang pairs) and
//    w/<id>.jpg, its 1200×630 link preview; pages of hidden and deleted works are removed (404.html takes old links);
//  · z/<hall>.html, en/z/<hall>.html — a page for every hall with its paintings, named as the hall's address on the
//    site (#hall-<hall>); a hall that is renamed or left empty loses its page;
//  · index.html — the catalogue as JSON between the <!-- ko:snapshot --> markers (the site shows it at once, then
//    refreshes from Supabase) and «Усі роботи», a plain list of links, between the <!-- ko:catalog --> markers;
//  · sitemap.xml and w/products.xml, the Google Merchant Center feed.
// Half an answer of the base must not reach the site (a sold painting would be for sale again), so the run stops and
// writes nothing when a table does not come or has suddenly lost its rows. FORCE=true: the change is meant.
// Local test without Supabase, in a copy of the repo (files are rewritten in place):
//   PREVIEW_ITEMS=data.json node .github/scripts/work-previews.mjs
//   data.json: {items, halls, settings} or just the items array; img may be a path relative to the repo root.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'w');
const OUT_EN = path.join(ROOT, 'en', 'w'); // English twins of the work pages
const OUT_Z = path.join(ROOT, 'z');        // pages of the halls
const OUT_Z_EN = path.join(ROOT, 'en', 'z');
const MANIFEST = path.join(OUT, 'previews.json');
const RENDER_VERSION = 1; // bump to re-render every image
const W = 1200, H = 630;
const WALL = { r: 233, g: 228, b: 220 };
const NOT_PAINTINGS = ['postcards', 'boxes', 'projects', 'workshops']; // same split as index.html → applyRows

const read = (f) => fs.readFile(path.join(ROOT, f), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
const stop = (why) => { console.error('::error::' + why + '. Nothing is written, the site stays as it was.'); process.exit(1); }; // a red run: GitHub writes a letter

// Same rules as the site (index.html → fmtSize / money / translit / thumbOf / dims).
const fmtSize = (s) => {
  let t = String(s || '').trim();
  if (!t) return '';
  t = t.replace(/(\d)\s*[xXхХ×*]\s*(?=\d)/g, '$1 × ');
  t = t.replace(/(\d)\s*(см|cm)\.?/gi, '$1 см');
  if (/^\d+(?:[.,]\d+)?(?: × \d+(?:[.,]\d+)?)+$/.test(t)) t += ' см';
  return t;
};
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + ' ₴';
const TR = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'io', ъ: '' };
const translit = (s) => String(s || '').toLowerCase().split('').map(c => (TR[c] !== undefined ? TR[c] : c)).join('')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
const thumbOf = (url) => String(url || '').replace(/-full\.(webp|jpe?g)(?=$|\?)/i, '-thumb.$1');
const dims = (url) => { const m = String(url || '').match(/-(\d{2,5})x(\d{2,5})-(?:full|thumb)\./); return m ? { w: +m[1], h: +m[2] } : null; };

// The public address comes from index.html's og:url (a custom domain only needs changing there); Telegram from its JSON-LD.
const index = await read('index.html');
const site = ((index.match(/<meta property="og:url" content="([^"]+)"/) || [])[1] || '').replace(/\/?$/, '/');
if (!/^https?:\/\//.test(site)) throw new Error('og:url not found in index.html');
const tg = (index.match(/https:\/\/t\.me\/([A-Za-z0-9_]+)/) || [])[1] || 'kate_art_tort';

async function loadData() {
  if (process.env.PREVIEW_ITEMS) {
    const d = JSON.parse(await fs.readFile(process.env.PREVIEW_ITEMS, 'utf8'));
    return Array.isArray(d) ? { items: d, halls: [], settings: [] } : { items: d.items || [], halls: d.halls || [], settings: d.settings || [] };
  }
  const cfg = await read('supabase-config.js');
  const url = (cfg.match(/url:\s*["']([^"']+)/) || [])[1];
  const key = (cfg.match(/anonKey:\s*["']([^"']+)/) || [])[1];
  if (!url || !key) throw new Error('Supabase is not configured in supabase-config.js');
  // a short break of the base gets two more tries
  const get = async (q) => {
    for (let n = 1; ; n++) {
      try {
        const r = await fetch(url + '/rest/v1/' + q, { headers: { apikey: key }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } catch (e) {
        if (n === 3) stop('Supabase does not give ' + q.split('?')[0] + ': ' + e.message);
        await new Promise((ok) => setTimeout(ok, n * (process.env.RETRY_MS || 5000)));
      }
    }
  };
  const [items, halls, settings] = await Promise.all([
    get('items?select=*&order=sort_order.asc'), get('halls?select=*&order=sort_order.asc'), get('settings?select=*')
  ]);
  return { items, halls, settings };
}

// Visible paintings in halls exactly like the site's hallGroups(): halls table order, then halls only referenced by
// works, then works without a hall («Інші роботи»); same slugs and labels, so a page and the site name a hall alike.
function hallGroups(works, halls) {
  const strip = (s, re) => String(s || '').replace(re, '').trim();
  const map = new Map();
  const add = (key, uk, en, h = {}) => {
    if (!map.has(key)) map.set(key, { key, num: h.num, title: { uk, en: en || uk }, note: { uk: h.note || '', en: h.note_en || h.note || '' }, works: [] });
    return map.get(key);
  };
  halls.forEach((h) => add(h.name || '', strip(h.name, /^Зала\s+\S+\s*·\s*/) || h.name || '', strip(h.name_en, /^Hall\s+\S+\s*·\s*/), h));
  works.forEach((w) => { const k = w.hall || ''; (map.get(k) || (k ? add(k, k, w.hall_en) : add('', T.uk.other, T.en.other))).works.push(w); });
  const list = [...map.values()].filter(g => g.works.length).sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1));
  const used = new Set();
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  list.forEach((g, i) => {
    // the admin's «Мітка» («|||» typed for III reads as Roman), else the place in the list
    g.num = String(g.num || '').trim().replace(/\|/g, 'I') || (g.key ? roman[i] || String(i + 1) : '');
    let slug = 'hall-' + (translit(g.title.uk) || String(i + 1));
    while (used.has(slug)) slug += '-' + (i + 1);
    used.add(slug);
    g.slug = slug;
  });
  return list;
}

async function imageBytes(src) {
  if (!/^https?:\/\//.test(src)) return fs.readFile(path.join(ROOT, src));
  const r = await fetch(src);
  if (!r.ok) throw new Error(src + ': HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

let sharp;
async function render(src, file) {
  if (!sharp) sharp = (await import('sharp')).default;
  const input = await imageBytes(src);
  const meta = await sharp(input).metadata();
  const s = Math.min(1080 / meta.width, (H - 84) / meta.height);
  const w = Math.round(meta.width * s), h = Math.round(meta.height * s);
  const left = Math.round((W - w) / 2), top = Math.round((H - h) / 2) - 4;
  const art = await sharp(input).resize(w, h).removeAlpha().toBuffer();
  // soft gallery shadow under the canvas, a little lower than the painting (light from above)
  const shadow = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter></defs>` +
    `<rect x="${left + 10}" y="${top + 26}" width="${w - 20}" height="${h - 12}" fill="rgb(20,19,15)" fill-opacity=".34" filter="url(#b)"/>` +
    `<rect x="${left}" y="${top + 2}" width="${w}" height="${h}" fill="rgb(20,19,15)" fill-opacity=".12"/></svg>`
  );
  await sharp({ create: { width: W, height: H, channels: 3, background: WALL } })
    .composite([{ input: shadow }, { input: art, left, top }])
    .jpeg({ quality: 84, mozjpeg: true })
    .toFile(file);
}

const CSS = `:root{--bg:#E9E4DC;--ink:#1B1A16;--ink2:#3B3830;--muted:#615C54;--terra:#9E4317;--btn:#0A1C3B;--btn-ink:#E9E4DC;--line:rgba(27,26,22,.18)}
[data-theme="dark"]{--bg:#0A1C3B;--ink:#E9E4DC;--ink2:#E7E0D3;--muted:#A39C8D;--terra:#E88F66;--btn:#E9E4DC;--btn-ink:#0A1C3B;--line:rgba(233,228,220,.3)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:400 16px/1.6 "Commissioner",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
a:hover{color:var(--terra)}
.top,.work,.hall,.more,footer{max-width:1280px;margin:0 auto;padding-left:clamp(18px,4vw,52px);padding-right:clamp(18px,4vw,52px)}
.top{display:flex;justify-content:space-between;align-items:center;gap:16px;padding-top:16px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.logo{display:flex;flex-direction:column;line-height:1.05}
.logo b{font:400 19px/1.05 "Cormorant Garamond",serif;letter-spacing:.18em;text-transform:uppercase}
.logo span{font-size:9.5px;letter-spacing:.34em;text-transform:uppercase;color:var(--muted);padding-left:2px}
.back{font-size:13.5px;color:var(--ink2);white-space:nowrap}
.tr{display:flex;align-items:center;gap:18px}
.lang{font-size:13.5px;font-weight:450;letter-spacing:.01em;border:1px solid var(--line);border-radius:999px;padding:6px 12px}
.work{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:clamp(28px,5vw,72px);align-items:center;padding-top:clamp(28px,5vw,64px);padding-bottom:clamp(40px,6vw,80px)}
@media (max-width:820px){.work{grid-template-columns:1fr}}
.hall{padding-top:clamp(28px,5vw,64px);padding-bottom:clamp(32px,5vw,56px)}
.hall .desc{max-width:62ch}
.art{margin:0;display:flex;justify-content:center}
.art img{display:block;max-width:100%;width:auto;height:auto;max-height:78vh;box-shadow:0 50px 80px -40px rgba(20,19,15,.55),0 4px 12px rgba(20,19,15,.16)}
.crumbs{font-size:13.5px;color:var(--terra)}
h1{font:400 clamp(34px,4.6vw,60px)/1.05 "Cormorant Garamond",serif;margin:14px 0 8px}
.en{margin:0 0 16px;color:var(--muted);font-size:14px}
.meta{font-size:14px;color:var(--ink2);margin:0 0 22px;line-height:1.6}
.desc{font-size:16px;line-height:1.75;color:var(--ink2);margin:0 0 26px;max-width:46ch;white-space:pre-line}
.price{display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:14px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin:0 0 24px}
.price b{font:400 clamp(28px,3vw,36px) "Cormorant Garamond",serif}
.price span{font-size:13px;color:var(--muted)}
.price b[data-st]::before{content:"";display:inline-block;width:.32em;height:.32em;border-radius:50%;margin-right:.4em;vertical-align:.12em}
.price b[data-st=sold]::before{background:#C4552A;box-shadow:0 0 0 .14em rgba(196,85,42,.18)}
.price b[data-st=reserved]::before{box-shadow:inset 0 0 0 1.5px #C7A17A}
.actions{display:flex;flex-wrap:wrap;gap:12px}
.btn{display:inline-flex;align-items:center;min-height:48px;padding:0 28px;font-size:13.5px;font-weight:450;letter-spacing:.01em;background:var(--btn);color:var(--btn-ink);transition:background-color .3s ease,color .3s ease,border-color .3s ease}
.btn:hover{background:var(--terra);color:#F3EFE8}
.btn.line{background:none;color:var(--ink);border:1px solid var(--line)}
.btn.line:hover{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
.note{font-size:13px;color:var(--muted);margin:18px 0 0;line-height:1.6}
.more{padding-bottom:clamp(48px,6vw,80px)}
.more h2{font:300 clamp(24px,2.6vw,34px)/1.15 "Cormorant Garamond",serif;margin:0 0 24px;padding-top:32px;border-top:1px solid var(--line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(44%,220px),1fr));gap:28px 18px}
.frame{aspect-ratio:4/5;display:flex;align-items:flex-end;justify-content:center}
.frame img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;box-shadow:0 22px 34px -22px rgba(20,19,15,.5)}
.more .t{display:block;font:500 21px/1.2 "Cormorant Garamond",serif;margin-top:14px}
.more .p{display:block;font-size:13px;color:var(--muted);margin-top:4px}
footer{display:flex;flex-wrap:wrap;gap:10px 24px;justify-content:space-between;padding-top:22px;padding-bottom:34px;border-top:1px solid var(--line);font-size:13.5px;letter-spacing:.01em;color:var(--muted)}
footer nav{display:flex;flex-wrap:wrap;gap:10px 22px}
h1,.price b,.more .t{font-variant-numeric:lining-nums}
footer a,.crumbs a,.back,.logo{padding:11px 4px;margin:-11px -4px}`;

const titleOf = (it) => String(it.title || '').trim() || 'Картина';
const detailsOf = (it) => [String(it.tech || '').trim(), fmtSize(it.size), String(it.year || '').trim()].filter(Boolean).join(' · ');

// «Продано» / «Резерв» set in the admin: settings.status = {"<item id>": "sold" | "reserved"} (filled after loadData()).
let STATUS = {};
const statusOf = (id) => (STATUS[String(id)] === 'sold' || STATUS[String(id)] === 'reserved' ? STATUS[String(id)] : '');

// Page texts per language. English pages (en/w/<id>.html) use the *_en columns, falling back to Ukrainian.
const T = {
  uk: {
    htmlLang: 'uk', locale: 'uk_UA', alt: 'en_US', site: 'Катерина Онокало', artist: 'Катерина Онокало', painting: 'картина',
    one: 'Єдиний екземпляр', sold: 'Продано', reserved: 'Резерв', soldNote: 'Вже у новому домі', reservedNote: 'Можна стати в чергу',
    onRequest: 'Ціна за запитом', onRequestLc: 'ціна за запитом', price: 'Ціна', original: 'Авторська робота Катерини Онокало',
    stub: (hall) => `Авторська картина Катерини Онокало${hall ? ` із зали «${hall}»` : ''}. Єдиний екземпляр, написаний вручну; схожу роботу можна замовити у вашому розмірі.`,
    oneLc: 'єдиний екземпляр', gallery: 'Галерея', toHall: 'До зали', toGallery: 'До галереї', other: 'Інші роботи',
    btnSold: 'Хочу схожу — у Telegram', btnOrder: 'Замовити в Telegram', btnAsk: 'Запитати в Telegram', open: 'Відкрити в галереї',
    note: 'Оплата й доставка — у Telegram: відповідаю сама. Доставка Україною і за кордон.', commission: 'Картина на замовлення',
    nav: 'Навігація', switchLabel: 'EN', switchTitle: 'English',
    msgSold: (t, l) => `Вітаю! Мені дуже сподобалась ваша робота «${t}» — бачу, що вона вже продана. Чи можете написати схожу?\n${l}`,
    msgOrder: (t, s, p, l) => `Вітаю! Хочу замовити «${t}»${s ? ', ' + s : ''}, ${p}.\n${l}`,
    msgAsk: (t, l) => `Вітаю! Розкажіть детальніше про «${t}»\n${l}`,
    q: (t) => `«${t}»`, artform: 'Живопис',
    hall: 'Зала', paintings: ['картина', 'картини', 'картин'], from: 'від', by: 'Катерини Онокало',
    hallStub: (hall) => `Авторські картини Катерини Онокало${hall ? ` із зали «${hall}»` : ''}. Кожна — єдиний екземпляр, написаний вручну; схожу роботу можна замовити у вашому розмірі.`,
    hallTail: 'Авторський живопис, кожна робота — єдиний екземпляр.',
    openHall: 'Відкрити залу в галереї', hallWorks: 'Картини зали', paintingsTitle: 'Картини', otherHalls: 'Інші зали'
  },
  en: {
    htmlLang: 'en', locale: 'en_US', alt: 'uk_UA', site: 'Kateryna Onokalo', artist: 'Kateryna Onokalo', painting: 'painting',
    one: 'One of a kind', sold: 'Sold', reserved: 'Reserved', soldNote: 'Already in its new home', reservedNote: 'Join the waiting list',
    onRequest: 'Price on request', onRequestLc: 'price on request', price: 'Price', original: 'An original work by Kateryna Onokalo',
    stub: (hall) => `An original painting by Kateryna Onokalo${hall ? ` from the hall “${hall}”` : ''}. One of a kind, painted by hand; a similar piece can be commissioned in your size.`,
    oneLc: 'one of a kind', gallery: 'Gallery', toHall: 'Back to the hall', toGallery: 'Back to the gallery', other: 'Other works',
    btnSold: 'I want a similar one — Telegram', btnOrder: 'Order via Telegram', btnAsk: 'Ask via Telegram', open: 'Open in the gallery',
    note: 'Payment and delivery are arranged in Telegram — I reply myself. Shipping within Ukraine and worldwide.', commission: 'Commission a painting',
    nav: 'Breadcrumbs', switchLabel: 'UA', switchTitle: 'Українською',
    msgSold: (t, l) => `Hello! I love your painting “${t}” — I see it has been sold. Could you paint a similar one?\n${l}`,
    msgOrder: (t, s, p, l) => `Hello! I would like to order “${t}”${s ? ', ' + s : ''}, ${p}.\n${l}`,
    msgAsk: (t, l) => `Hello! Could you tell me more about “${t}”?\n${l}`,
    q: (t) => `“${t}”`, artform: 'Painting',
    hall: 'Hall', paintings: ['painting', 'paintings', 'paintings'], from: 'from', by: 'by Kateryna Onokalo',
    hallStub: (hall) => `Original paintings by Kateryna Onokalo${hall ? ` from the hall “${hall}”` : ''}. Each is one of a kind, painted by hand; a similar piece can be commissioned in your size.`,
    hallTail: 'Original paintings, each one of a kind.',
    openHall: 'Open the hall in the gallery', hallWorks: 'Paintings in this hall', paintingsTitle: 'Paintings', otherHalls: 'Other halls'
  }
};
const pageUrl = (id, lang) => `${site}${lang === 'en' ? 'en/' : ''}w/${id}.html`;
// A hall's page is named as its address on the site: #hall-<name> → z/<name>.html
const hallFile = (g) => g.slug.slice(5);
const hallUrl = (g, lang) => `${site}${lang === 'en' ? 'en/' : ''}z/${hallFile(g)}.html`;
const loc = (it, f, lang) => String((lang === 'en' && it[f + '_en']) || it[f] || '').trim();
const sizeOf = (it, lang) => { const s = fmtSize(it.size); return lang === 'en' ? s.replace(/ см/g, ' cm') : s; };
const priceOf = (it, L) => { const st = statusOf(it.id); return st ? L[st] : it.price > 0 ? money(it.price) : L.onRequest; };
// The beginning of a text for a search engine's snippet: whole words, about n characters.
const brief = (text, n = 110) => {
  const t = String(text).replace(/\s+/g, ' ').trim(), cut = t.lastIndexOf(' ', n);
  return t.length <= n ? t : t.slice(0, cut > n / 2 ? cut : n).replace(/[\s,;:—–-]+$/, '') + '…';
};
// Same rule as the site (index.html → plural).
const plural = (n, forms, lang) => {
  if (lang === 'en') return n === 1 ? forms[0] : forms[2];
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? forms[0] : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? forms[1] : forms[2];
};
// w/ and z/ lie one folder under the site, their English twins two.
const upOf = (lang) => (lang === 'en' ? '../../' : '../');
const homeOf = (lang) => (lang === 'en' ? '../../?lang=en' : '../'); // the gallery in the same language
const fromRoot = (src, lang) => (/^https?:\/\//.test(src) ? src : upOf(lang) + src); // a local test image has a path from the root
// A painting in a row of paintings; `dir` leads from the page to w/.
const card = (w, lang, dir, lazy = true) => {
  const t = dims(w.img), wt = loc(w, 'title', lang) || titleOf(w);
  return `<a href="${dir}${esc(String(w.id))}.html"><span class="frame"><img src="${esc(fromRoot(thumbOf(w.img), lang))}" alt="${esc(wt)}"${t ? ` width="${t.w}" height="${t.h}"` : ''}${lazy ? ' loading="lazy"' : ''} decoding="async"></span><span class="t">${esc(wt)}</span><span class="p">${esc(priceOf(w, T[lang]))}</span></a>`;
};

// What stands around the own part of every page. o.file: the page from the root, the same in both languages.
function whole(lang, o, body) {
  const L = T[lang], up = upOf(lang), home = homeOf(lang), twin = lang === 'en' ? 'uk' : 'en';
  const url = (l) => site + (l === 'en' ? 'en/' : '') + o.file;
  return `<!DOCTYPE html>
<html lang="${L.htmlLang}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta name="robots" content="max-image-preview:large">
<meta name="theme-color" content="#0A1C3B">
<link rel="canonical" href="${esc(url(lang))}">
<link rel="alternate" hreflang="uk" href="${esc(url('uk'))}">
<link rel="alternate" hreflang="en" href="${esc(url('en'))}">
<link rel="alternate" hreflang="x-default" href="${esc(url('uk'))}">
<meta property="og:type" content="website">
<meta property="og:locale" content="${L.locale}">
<meta property="og:locale:alternate" content="${L.alt}">
<meta property="og:site_name" content="${esc(L.site)}">
<meta property="og:title" content="${esc(o.ogTitle)}">
<meta property="og:description" content="${esc(o.ogDesc)}">
<meta property="og:url" content="${esc(url(lang))}">
<meta property="og:image" content="${esc(o.image)}">
<meta property="og:image:width" content="${W}">
<meta property="og:image:height" content="${H}">
<meta property="og:image:alt" content="${esc(o.imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="${up}img/favicon.svg">
<link rel="apple-touch-icon" href="${up}img/favicon-180.png">
${o.preload ? `<link rel="preload" href="${esc(o.preload)}" as="image" fetchpriority="high">\n` : ''}<link rel="stylesheet" href="${up}fonts/fonts.css">
<script>try{if(localStorage.getItem('ko_theme')==='light')document.documentElement.setAttribute('data-theme','light')}catch(e){}</script>
<script type="application/ld+json">${JSON.stringify(o.ld).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style>
</head>
<body>
<header class="top">
<a class="logo" href="${home}"><b>${lang === 'en' ? 'Onokalo' : 'Онокало'}</b><span>Kateryna · Fine Art</span></a>
<span class="tr"><a class="back" href="${home}#${esc(o.back.to)}">⟵ ${esc(o.back.text)}</a><a class="lang" href="${up}${twin === 'en' ? 'en/' : ''}${esc(o.file)}" hreflang="${twin}" lang="${twin}" title="${L.switchTitle}">${L.switchLabel}</a></span>
</header>
${body}<footer><span>© ${new Date().getFullYear()} Kateryna Onokalo</span><nav><a href="${home}">${L.gallery}</a><a href="https://t.me/${esc(tg)}" target="_blank" rel="noopener">Telegram</a><a href="${home}#order">${L.commission}</a></nav></footer>
</body>
</html>
`;
}

function page(it, v, group, more, moreTitle, lang = 'uk') {
  const L = T[lang], home = homeOf(lang);
  const id = String(it.id);
  const title = loc(it, 'title', lang) || titleOf(it);
  const titleUa = titleOf(it);
  const size = sizeOf(it, lang);
  const tech = loc(it, 'tech', lang);
  const details = [tech, size, String(it.year || '').trim()].filter(Boolean).join(' · ');
  const text = loc(it, 'description', lang);
  const st = statusOf(it.id);
  const priced = it.price > 0;
  const price = priceOf(it, L);
  const note = st === 'sold' ? L.soldNote : st === 'reserved' ? L.reservedNote : L.one;
  const self = pageUrl(id, lang);
  const d = dims(it.img);
  const kind = [tech ? tech.charAt(0).toLowerCase() + tech.slice(1) : L.painting, size].filter(Boolean).join(', ');
  const summary = (details ? details + '. ' : '') + L.original + ', ' + L.oneLc + '.';
  const metaDesc = `${L.q(title)} — ${details ? details + '. ' : ''}${text ? brief(text) + ' ' : ''}${st ? price + '.' : priced ? L.price + ' ' + price + '.' : L.onRequest + '.'} ${L.original}.`;
  const msg = st === 'sold' ? L.msgSold(title, self) : priced && !st ? L.msgOrder(title, size, price, self) : L.msgAsk(title, self);
  const order = `https://t.me/${tg}?text=${encodeURIComponent(msg)}`;
  const hallName = group.title[lang];
  // Until Kateryna writes a description, a neutral one built only from facts (her text replaces it).
  const shown = text || L.stub(group && group.key ? hallName : '');
  const artwork = {
    '@type': priced ? ['Product', 'VisualArtwork'] : 'VisualArtwork',
    '@id': self + '#artwork', name: title, url: self, image: [it.img, `${site}w/${id}.jpg`], inLanguage: L.htmlLang,
    description: text || summary, creator: { '@id': site + '#artist' }, artform: L.artform
  };
  if (tech) artwork.artMedium = tech;
  if (it.year) artwork.dateCreated = String(it.year);
  if (priced) {
    artwork.brand = { '@type': 'Brand', name: L.artist };
    artwork.offers = { '@type': 'Offer', price: String(it.price), priceCurrency: 'UAH', availability: 'https://schema.org/' + (st === 'sold' ? 'SoldOut' : st === 'reserved' ? 'Reserved' : 'InStock'), itemCondition: 'https://schema.org/NewCondition', url: self, seller: { '@id': site + '#artist' } };
  }
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [artwork, { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: L.artist, item: lang === 'en' ? site + '?lang=en' : site },
      { '@type': 'ListItem', position: 2, name: hallName, item: hallUrl(group, lang) },
      { '@type': 'ListItem', position: 3, name: title, item: self }
    ] }]
  };
  return whole(lang, {
    file: `w/${id}.html`, title: `${L.q(title)} — ${kind} | ${L.site}`, desc: metaDesc,
    ogTitle: `${L.q(title)} — ${st ? price : priced ? price : L.onRequestLc}`, ogDesc: summary,
    image: `${site}w/${id}.jpg?v=${v}`, imageAlt: title, preload: fromRoot(it.img, lang), ld,
    back: { to: group.slug, text: group.key ? L.toHall : L.toGallery }
  }, `<main class="work">
<figure class="art"><img src="${esc(fromRoot(it.img, lang))}" alt="${esc(`${title} — ${kind}, ${L.artist}`)}"${d ? ` width="${d.w}" height="${d.h}"` : ''} fetchpriority="high" decoding="async"></figure>
<div>
<nav class="crumbs" aria-label="${L.nav}"><a href="${home}">${L.gallery}</a> · <a href="../z/${esc(hallFile(group))}.html">${esc(hallName)}</a></nav>
<h1>${esc(title)}</h1>
${lang === 'uk' && title !== loc(it, 'title', 'en') && loc(it, 'title', 'en') ? `<p class="en" lang="en">${esc(loc(it, 'title', 'en'))}</p>\n` : lang === 'en' && titleUa !== title ? `<p class="en" lang="uk">${esc(titleUa)}</p>\n` : ''}${details ? `<p class="meta">${esc(details)}</p>\n` : ''}<p class="desc">${esc(shown)}</p>\n<div class="price"><b${st ? ` data-st="${st}"` : ''}>${esc(price)}</b><span>${esc(note)}</span></div>
<div class="actions"><a class="btn" href="${esc(order)}" target="_blank" rel="noopener">${st === 'sold' ? L.btnSold : priced && !st ? L.btnOrder : L.btnAsk}</a><a class="btn line" href="${home}#work-${esc(id)}">${L.open}</a></div>
<p class="note">${L.note}</p>
</div>
</main>
${more.length ? `<section class="more"><h2>${esc(moreTitle)}</h2><div class="grid">${more.map((w) => card(w, lang, '')).join('')}</div></section>\n` : ''}`);
}

// A hall: what Kateryna wrote about it (until then a neutral text built only from facts) and its paintings.
// list: its paintings that have a page; others: the other halls as { g, list }; image: the link preview.
function hallPage(g, list, others, image, lang) {
  const L = T[lang], home = homeOf(lang);
  const title = g.title[lang], self = hallUrl(g, lang), note = g.note[lang].trim();
  const count = (n) => n + ' ' + plural(n, L.paintings, lang);
  const prices = list.filter((w) => w.price > 0 && statusOf(w.id) !== 'sold').map((w) => +w.price);
  const from = prices.length ? L.from + ' ' + money(Math.min(...prices)) : '';
  const facts = count(list.length) + ' ' + L.by + (from ? ', ' + from : '') + '.';
  const text = note || L.hallStub(g.key ? title : '');
  const label = g.key ? L.hall + (g.num ? ' ' + g.num : '') : '';
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [{
      '@type': 'CollectionPage', '@id': self + '#hall', name: title, url: self, inLanguage: L.htmlLang, description: text,
      isPartOf: { '@id': site + '#website' }, about: { '@id': site + '#artist' },
      mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.map((w, i) => ({ '@type': 'ListItem', position: i + 1, name: loc(w, 'title', lang) || titleOf(w), url: pageUrl(String(w.id), lang) })) }
    }, { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: L.artist, item: lang === 'en' ? site + '?lang=en' : site },
      { '@type': 'ListItem', position: 2, name: title, item: self }
    ] }]
  };
  const hallCard = (o) => {
    const w = o.list[0], t = dims(w.img);
    return `<a href="${esc(hallFile(o.g))}.html"><span class="frame"><img src="${esc(fromRoot(thumbOf(w.img), lang))}" alt="${esc(loc(w, 'title', lang) || titleOf(w))}"${t ? ` width="${t.w}" height="${t.h}"` : ''} loading="lazy" decoding="async"></span><span class="t">${esc(o.g.title[lang])}</span><span class="p">${esc(count(o.list.length))}</span></a>`;
  };
  return whole(lang, {
    file: `z/${hallFile(g)}.html`, title: `${title} — ${L.paintings[1]} | ${L.site}`,
    desc: `${title}: ${facts} ${note ? brief(note) + ' ' : ''}${L.hallTail}`,
    ogTitle: `${title} — ${count(list.length)}`, ogDesc: facts + ' ' + L.hallTail, image, imageAlt: title, ld,
    back: { to: 'halls', text: L.gallery }
  }, `<main class="hall">
<nav class="crumbs" aria-label="${L.nav}"><a href="${home}">${L.gallery}</a>${label ? ` · <span aria-current="page">${esc(label)}</span>` : ''}</nav>
<h1>${esc(title)}</h1>
<p class="meta">${esc(count(list.length) + (from ? ' · ' + from : ''))}</p>
<p class="desc">${esc(text)}</p>
<div class="actions"><a class="btn" href="${home}#${esc(g.slug)}">${g.key ? L.openHall : L.open}</a><a class="btn line" href="${home}#order">${L.commission}</a></div>
<p class="note">${L.note}</p>
</main>
<section class="more"><h2>${g.key ? L.hallWorks : L.paintingsTitle}</h2><div class="grid">${list.map((w, i) => card(w, lang, '../w/', i > 3)).join('')}</div></section>
${others.length ? `<section class="more"><h2>${L.otherHalls}</h2><div class="grid">${others.map(hallCard).join('')}</div></section>\n` : ''}`);
}

// Inside the page template (x-dc): no {{ }} in generated text.
const tpl = (s) => esc(String(s).replace(/[{}]/g, ''));
function catalog(groups, paged) {
  const n = groups.reduce((s, g) => s + g.works.length, 0);
  const hall = (g) => (Object.hasOwn(paged, hallFile(g)) ? `<a href="z/${tpl(hallFile(g))}.html">${tpl(g.title.uk)}</a>` : tpl(g.title.uk));
  return `<details class="dc-catalog"><summary><span data-en="All works">Усі роботи</span><span>${n}</span></summary>` +
    groups.map(g => `<p><b>${hall(g)}</b> ` + g.works.map(w => `<a href="w/${tpl(String(w.id))}.html">${tpl(titleOf(w))}</a>`).join(', ') + '</p>').join('') +
    '</details>';
}

const inject = (html, name, content) => {
  const re = new RegExp('(<!-- ko:' + name + ' -->)[\\s\\S]*?(<!-- /ko:' + name + ' -->)');
  if (!re.test(html)) throw new Error('marker <!-- ko:' + name + ' --> not found in index.html');
  return html.replace(re, (m, a, b) => a + content + b);
};

// ---- run ----
const data = await loadData();
try { const s = data.settings.find((x) => x.key === 'status'); const m = JSON.parse((s && s.value) || '{}'); STATUS = m && typeof m === 'object' ? m : {}; } catch (e) { STATUS = {}; }
const byOrder = (a, b) => (a.sort_order || 0) - (b.sort_order || 0) || String(a.id || a.name || '').localeCompare(String(b.id || b.name || ''));
const rows = data.items.filter(it => it && it.id && !it.hidden).sort(byOrder);
const halls = data.halls.slice().sort(byOrder);
const isPainting = (it) => it.img && !NOT_PAINTINGS.includes(it.cat) && /^[A-Za-z0-9-]+$/.test(String(it.id));
const works = rows.filter(isPainting);
if (!process.env.PREVIEW_ITEMS && process.env.FORCE !== 'true') {
  let was = null;
  try { was = JSON.parse(index.match(/id="ko-snapshot">([\s\S]*?)<\/script>/)[1]); } catch (e) {}
  const lost = was ? [
    ['paintings', was.items.filter(isPainting).length, works.length, 0.5], ['works and photos', was.items.length, rows.length, 0.5],
    ['halls', was.halls.length, halls.length, 0], ['settings', was.settings.length, data.settings.length, 0]
  ].filter(([, had, now, part]) => (part ? had >= 4 && now < had * part : had && !now)) : [];
  if (lost.length) stop('The base has suddenly lost its rows (' + lost.map(([what, had, now]) => `${what}: ${had} → ${now}`).join(', ') + '). If that is right, run «Work previews» by hand with «force»');
}
const groups = hallGroups(works, halls);
const groupOf = new Map();
groups.forEach(g => g.works.forEach(w => groupOf.set(String(w.id), g)));

for (const dir of [OUT, OUT_EN, OUT_Z, OUT_Z_EN]) await fs.mkdir(dir, { recursive: true });
let manifest = {};
try { manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8')); } catch (e) {}
const old = manifest.works || {};
const next = {};
let rendered = 0, pages = 0, failed = 0;
// writes a page when it has changed
const put = async (file, body) => {
  let cur = '';
  try { cur = await fs.readFile(file, 'utf8'); } catch (e) {}
  if (cur !== body) { await fs.writeFile(file, body); pages++; }
};
for (const it of works) {
  const id = String(it.id);
  const v = hash(RENDER_VERSION + '|' + it.img);
  const jpg = path.join(OUT, id + '.jpg');
  const prev = old[id] || {};
  let have = prev.v === v;
  if (have) { try { await fs.access(jpg); } catch (e) { have = false; } }
  if (!have) {
    try { await render(it.img, jpg); rendered++; } catch (e) { console.warn('skip', id, e.message); failed++; if (old[id]) next[id] = Object.assign({ mod: today }, old[id]); continue; }
  }
  const g = groupOf.get(id);
  const same = g.works.filter(w => w !== it);
  const more = (same.length >= 2 ? same : same.concat(works.filter(w => w !== it && !same.includes(w)))).slice(0, 4);
  const moreTitle = same.length >= 2 ? `Ще із зали «${g.title.uk}»` : 'Ще роботи';
  const moreTitleEn = same.length >= 2 ? `More from the hall “${g.title.en}”` : 'More works';
  const html = page(it, v, g, more, moreTitle, 'uk');
  const htmlEn = page(it, v, g, more, moreTitleEn, 'en');
  const h = hash(html), he = hash(htmlEn);
  next[id] = { v, h, mod: prev.h === h && prev.mod ? prev.mod : today, he, modEn: prev.he === he && prev.modEn ? prev.modEn : today };
  await put(path.join(OUT, id + '.html'), html);
  await put(path.join(OUT_EN, id + '.html'), htmlEn);
}
// a page for every hall that has a painting with a page; its link preview is the one of its first painting
const paged = groups.map((g) => ({ g, list: g.works.filter((w) => next[String(w.id)]) })).filter((x) => x.list.length);
const oldHalls = manifest.halls || {}, nextHalls = {};
for (const { g, list } of paged) {
  const name = hallFile(g), prev = Object.hasOwn(oldHalls, name) ? oldHalls[name] : {}, first = String(list[0].id);
  const others = paged.filter((x) => x.g !== g), image = `${site}w/${first}.jpg?v=${next[first].v}`;
  const html = hallPage(g, list, others, image, 'uk'), htmlEn = hallPage(g, list, others, image, 'en');
  const h = hash(html), he = hash(htmlEn);
  nextHalls[name] = { h, mod: prev.h === h && prev.mod ? prev.mod : today, he, modEn: prev.he === he && prev.modEn ? prev.modEn : today };
  await put(path.join(OUT_Z, name + '.html'), html);
  await put(path.join(OUT_Z_EN, name + '.html'), htmlEn);
}
// works that were hidden or deleted lose their pages, so do halls that were renamed or left empty
let removed = 0;
for (const [dir, kept] of [[OUT, next], [OUT_EN, next], [OUT_Z, nextHalls], [OUT_Z_EN, nextHalls]]) {
  for (const f of await fs.readdir(dir)) {
    const m = f.match(/^(.+)\.(html|jpg)$/);
    if (m && !Object.hasOwn(kept, m[1])) { await fs.rm(path.join(dir, f)); removed++; }
  }
}

// index.html: snapshot (what the site's loadSupabase() would fetch) + the plain catalogue
const clean = (r) => { const o = Object.assign({}, r); delete o.created_at; delete o.updated_at; return o; };
const snapshot = {
  items: rows.map(clean),
  halls: halls.map(clean),
  settings: data.settings.map(s => ({ key: s.key, value: s.value || '' })).sort((a, b) => String(a.key).localeCompare(String(b.key)))
};
let html = inject(index, 'snapshot', `<script type="application/json" id="ko-snapshot">${JSON.stringify(snapshot).replace(/</g, '\\u003c')}</script>`);
html = inject(html, 'catalog', catalog(groups, nextHalls));
const homeChanged = html !== index;
if (homeChanged) await fs.writeFile(path.join(ROOT, 'index.html'), html);
const home = homeChanged || !manifest.home ? today : manifest.home;

// Static info pages next to index.html (no lastmod: a checkout's file times would change it on every run).
const STATIC_PAGES = ['delivery.html', 'privacy.html', 'en/delivery.html', 'en/privacy.html'];
const staticPages = [];
for (const f of STATIC_PAGES) { try { await fs.access(path.join(ROOT, f)); staticPages.push(f); } catch (e) {} }

const alt = (uk, en) => `<xhtml:link rel="alternate" hreflang="uk" href="${esc(uk)}"/><xhtml:link rel="alternate" hreflang="en" href="${esc(en)}"/><xhtml:link rel="alternate" hreflang="x-default" href="${esc(uk)}"/>`;
const img = (it) => (/^https?:\/\//.test(it.img) ? `<image:image><image:loc>${esc(it.img)}</image:loc></image:image>` : '');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written by .github/scripts/work-previews.mjs: the site (UA + ?lang=en), its info pages, every hall and every work page in both languages. Submit in Google Search Console. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url><loc>${esc(site)}</loc><lastmod>${home}</lastmod>${alt(site, site + '?lang=en')}</url>
  <url><loc>${esc(site + '?lang=en')}</loc><lastmod>${home}</lastmod>${alt(site, site + '?lang=en')}</url>
${staticPages.map(f => `  <url><loc>${esc(site + f)}</loc></url>\n`).join('')}${paged.map(({ g }) => {
  const n = nextHalls[hallFile(g)], a = alt(hallUrl(g, 'uk'), hallUrl(g, 'en'));
  return `  <url><loc>${esc(hallUrl(g, 'uk'))}</loc><lastmod>${n.mod}</lastmod>${a}</url>\n  <url><loc>${esc(hallUrl(g, 'en'))}</loc><lastmod>${n.modEn}</lastmod>${a}</url>\n`;
}).join('')}${works.filter(it => next[String(it.id)]).map(it => {
  const id = String(it.id), n = next[id], a = alt(pageUrl(id, 'uk'), pageUrl(id, 'en'));
  return `  <url><loc>${esc(pageUrl(id, 'uk'))}</loc><lastmod>${n.mod}</lastmod>${a}${img(it)}</url>\n  <url><loc>${esc(pageUrl(id, 'en'))}</loc><lastmod>${n.modEn || n.mod}</lastmod>${a}${img(it)}</url>`;
}).join('\n')}
</urlset>
`;
let curMap = '';
try { curMap = await fs.readFile(path.join(ROOT, 'sitemap.xml'), 'utf8'); } catch (e) {}
if (curMap !== sitemap) await fs.writeFile(path.join(ROOT, 'sitemap.xml'), sitemap);

// Google Merchant Center feed (RSS 2.0 + g: namespace), submitted once by hand as <site>/w/products.xml.
// Only priced, visible paintings with a real page: Merchant needs a price, a landing page and a description.
const feedItems = works.filter(it => it.price > 0 && next[String(it.id)] && statusOf(it.id) !== 'sold').map((it) => {
  const id = String(it.id);
  const title = [titleOf(it), String(it.tech || '').trim(), fmtSize(it.size)].filter(Boolean).join(', ');
  const desc = (String(it.description || '').trim() || `Авторська картина Катерини Онокало. ${detailsOf(it)}.`).replace(/\s+/g, ' ').slice(0, 4900);
  const type = String(it.hall || '').trim();
  return `  <item>
   <g:id>${esc(id)}</g:id>
   <g:title>${esc(title.slice(0, 150))}</g:title>
   <g:description>${esc(desc)}</g:description>
   <g:link>${esc(pageUrl(id, 'uk'))}</g:link>
   <g:image_link>${esc(it.img)}</g:image_link>
   <g:availability>${statusOf(id) === 'reserved' ? 'out_of_stock' : 'in_stock'}</g:availability>
   <g:price>${Number(it.price)}.00 UAH</g:price>
   <g:condition>new</g:condition>
   <g:brand>Kateryna Onokalo</g:brand>
   <g:identifier_exists>no</g:identifier_exists>
   <g:google_product_category>500044</g:google_product_category>${type ? `
   <g:product_type>${esc('Картини > ' + type)}</g:product_type>` : ''}
  </item>`;
});
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written by .github/scripts/work-previews.mjs: Google Merchant Center feed of the paintings for sale. -->
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
 <channel>
  <title>Катерина Онокало — авторські картини</title>
  <link>${esc(site)}</link>
  <description>Авторський живопис Катерини Онокало: картини олією та акрилом у наявності.</description>
${feedItems.join('\n')}
 </channel>
</rss>
`;
const FEED = path.join(OUT, 'products.xml');
let curFeed = '';
try { curFeed = await fs.readFile(FEED, 'utf8'); } catch (e) {}
if (curFeed !== feed) await fs.writeFile(FEED, feed);

await fs.writeFile(MANIFEST, JSON.stringify({ home, works: next, halls: nextHalls }, null, 1) + '\n');
console.log(`works: ${works.length}, halls: ${paged.length}, images rendered: ${rendered}, pages written: ${pages}, files removed: ${removed}, failed: ${failed}, index.html ${homeChanged ? 'updated' : 'unchanged'}, sitemap ${curMap !== sitemap ? 'updated' : 'unchanged'}, feed: ${feedItems.length} items ${curFeed !== feed ? '(updated)' : '(unchanged)'}`);
if (failed && failed === works.length) process.exit(1);

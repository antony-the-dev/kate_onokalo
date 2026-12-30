# AGENTS.md — Kateryna Onokalo website

Portfolio and shop of the painter **Kateryna Onokalo** (abstract painting, oil and acrylic): https://kateonokalo.com.
She manages the content herself in an admin panel backed by Supabase; content never needs a code edit.

Other docs: `ДОКУМЕНТАЦІЯ.md` (set-up, accounts, SQL), `HANDOFF.md` (begun and not finished), `ПЛАН.md` (what is next), `DESIGN.md` (the design system),
`ІНСТРУКЦІЯ-ДЛЯ-КАТЕРИНИ.md` (the artist's guide, also shown in the admin).

## Rules

1. **Never edit `support.js`**, it is a generated runtime. The site's logic is the inline script of `index.html`.
2. **Never edit what the bot writes**: `w/`, `en/w/`, `z/`, `en/z/`, `sitemap.xml` and the text between the `ko:snapshot` and `ko:catalog` markers in `index.html`. Change `.github/scripts/work-previews.mjs` instead, and keep both marker pairs.
3. **`git pull --rebase` before every commit and push**: the bot commits to `main`. A push to `main` is a deploy (about a minute, Cloudflare builds it): push only when the owner asks for it; a big change goes through a branch and a pull request.
4. **Leave the `cron` line of `work-previews.yml` alone.** The schedule runs as the user who last changed it and silently stops when that is not the owner's account.
5. **Relative paths only** (`img/…`, `./support.js`), so local previews work. `w/*.html` and `z/*.html` use `../`, their twins under `en/` use `../../`, `404.html` works its base out in JS.
6. **No secrets in the repo**, private or not. The anon key in `supabase-config.js` is public by design (row-level security protects the data). The admin password is not stored here.
7. **The look is settled**: no new effects without Kateryna's say. No italic, no capitals except in the logo, a painting is never cropped or stretched, no effect ends with a cut edge.
8. `.assetsignore` names what is published, everything else stays inside. A new file of the site at the root goes into that list (a check watches it), an internal doc never does.
9. Comments and docs describe the present: why the code is as it is. What changed and when belongs in git. When behaviour changes, update this file and `ДОКУМЕНТАЦІЯ.md`.

## How it is built

Static files on Cloudflare Workers (branch `main`, settings in `wrangler.jsonc`), no build step and no code on the server; `npx wrangler dev` shows the hosting itself, with its 404 and addresses. Data, photos and the admin login live in Supabase.

`index.html` is one page on a small framework (`support.js` + React 18):

- The first screen (`<section id="top">`) is plain HTML at the top of `<body>`, its critical CSS is in `<head>`: it is painted and moving before any script has run (about 0.6 s on a slow phone, the wind at about 3 s). Don't put anything heavy before it.
- Everything else is the `<x-dc>` template and `class Component extends DCLogic` in `<script type="text/x-dc" data-dc-script>`; `renderVals()` returns the `{{ binding }}` values. Tags: `<helmet>` (styles, hoisted into `<head>`), `<sc-if value="{{ x }}">`, `<sc-for list="{{ arr }}" as="it">`, the `style-hover` attribute.
- In every `<img>` of the template `loading="lazy"` comes first and `src` last (after `sizes` and `srcset`): React sets the attributes as they are written and Safari starts the download at `src`. The other way round an iPhone loads every photo of the page before the first scroll.
- Scripts are `defer`, in this order: supabase-config, react, react-dom, stage, support. `scene.js` runs right after the first screen.
- `window.__resources = {}` stands before `support.js`: without this table the runtime downloads the page again and builds all of it a second time. So the template is what the browser's parser made of it: an `<sc-for>` straight inside a `<table>` or a `<select>` would be thrown out of it.
- `componentDidUpdate` runs at every tap: write to `<html>` there only what has changed, any writing restyles the whole page.

| File | What it is |
|---|---|
| `index.html` | the site |
| `scene.js` | `window.KoScene`: one clock for everything that moves, a small WebGL2 helper, the wind, the meadow of the first screen |
| `stage.js` | `window.KoStage`: the movers below the first screen |
| `admin.html` | the admin panel, standalone plain JS |
| `delivery.html`, `privacy.html`, `en/…` | info pages, written by hand in both languages: keep the twins in sync |
| `404.html` | `w/<id>` or `z/<hall>` without a page opens `#work-<id>` or `#hall-<hall>` on the site, anything else is "not found" |
| `w/`, `en/w/` | generated: a page per visible painting, `w/<id>.jpg` (link preview), `w/previews.json` (manifest), `w/products.xml` (Google Merchant Center feed) |
| `z/`, `en/z/` | generated: a page per hall with its visible paintings, named as the hall's address on the site (`#hall-<name>` → `z/<name>.html`). A renamed hall gets a new page, the old address opens the wall of the halls |
| `.github/scripts/work-previews.mjs` | the generator of the above. When a table does not come or has suddenly lost its rows, it stops, writes nothing and the run is red (`force` in «Run workflow» says the change is meant). `work-previews.yml` runs it on a schedule (asked for every 30 min, GitHub really starts it every 3 to 8 hours), by hand, and on a push of `index.html` or of the generator. The pages are static because Supabase cannot serve HTML on its default domain |
| `.github/scripts/backup.mjs` | a copy of the base and its photos outside Supabase, and the way back. `backup.yml` runs it after every run of the robot: when the base has changed (at most every two days) or the last copy is ten days old, the three tables and every photo they name become an artifact that GitHub keeps for 30 days. It reads with the public key and never keeps half a copy. `restore <folder>` puts back only what the base has lost, with the admin's login and the requests of `admin.html`; without `--write` it only tells |
| `.github/scripts/fetch-fonts.mjs`, `fetch-vendor.mjs` | download `fonts/` and `vendor/` again |
| `.github/scripts/signs-font.py` | draws `fonts/signs.woff2`: arrows, cross, tick, sun and moon as glyphs of the Commissioner family. In the texts they are plain characters; without the file each device shows its own (an iPhone: coloured emoji) |
| `.github/tests/` | the checks (see «Checks»); `checks.yml` runs them on GitHub in Chromium, Firefox and WebKit after every push |
| `fonts/`, `vendor/` | self-hosted fonts and libraries with their licences: the site makes no request to a CDN. React must match the hashes in `support.js`; `supabase.js` and the WebP encoder `webp_enc.*`, `webp_meta.js` are for the admin only |
| `img/live/` | the first screen (painting, the same canvas without its plants, mask of the plants), the flag, colour samples `pal-*`, `stroke.webp` (a drawn stroke for browsers without WebGL) |
| `img/film/` | frontal photos of four works for the wall (`CLEAN`), the commission film, the living room |

## Supabase

- **`items`**: `id` (uuid, made in the browser), `cat` (paintings, postcards, boxes, projects, workshops; anything else counts as a painting), `title`, `price` (UAH, 0 = on request), `size`, `tech`, `hall`, `description`, each text with an `_en` twin, `year`, `img` (public URL), `sort_order`, `hidden`, `created_at`. `projects` and `workshops` are photo-only: `title` is the photo's alt text. An `_en` value equal to the Ukrainian one means "not translated".
- **`halls`**: `num` (label), `name` (items refer to a hall by this string; the admin carries a rename over), `name_en`, `note`, `note_en`, `sort_order`.
- **`settings`** (`key`, `value`): `projects_intro`, `workshops_intro` (+ `_en`), `etsy_url`, `boxes_on` (`'1'` = the branded goods section is shown), `about_img1|2`, `interior_img1|2` (photos of the page, default from `img/`), `status` (JSON `{"<id>": "sold" | "reserved"}`), `texts` (JSON `{"<key>": {ua, en}}`, edits of the page's own texts).
- **Storage** bucket `items`: `<id>/<stamp>-<w>x<h>-full.<webp|jpg>` + `-thumb` (800 px, the same extension); photos of the page are under `page/`. The admin writes WebP in every browser: Safari cannot encode it itself, there `libWebp()` loads the encoder from `vendor/`; JPEG is the last resort. A new name per upload, cached for a year. The file of a replaced photo stays until the clean-up: the published pages name it until the robot comes. The site takes the thumbnail and the dimensions from the name. The photos of the page have a `srcset` (`srcSet()`): phones take the small copy.
- **Access**: everyone reads, only `authenticated` writes. Deleting files also needs the storage policies of SQL №3 in `ДОКУМЕНТАЦІЯ.md`; without them `remove()` silently deletes nothing. `admin.html?tools` opens on two tools: one stores old JPEGs again as WebP (`lightenPhotos()`: a row changes only after the new files have opened, the old ones stay; the screen of a phone is kept on), the other removes orphan files (`cleanupStorage()`): it compares with the base and the published page at that very moment, spares files younger than a day, and deletes nothing when any answer is missing or short.
- **Several devices**: Katya's phone and computer are often open together. A page may be hours old, so what it writes is only what was changed on it: `saveChanges()` sends the changed fields, `changeSetting()` reads a JSON setting (`status`, `texts`) right before it changes one entry of it. Nothing is deleted by a list from memory. A window that saves goes through `saving()`: signed in, one thing at a time, its buttons rest meanwhile; the lists come again after it, and `load()` never puts a late answer over a fresher one.

Supabase answers HEAD with `no-cache` whatever the file's header is: check caching with GET.

## The site

**Data.** `loadSupabase()` shows the snapshot in the page at once, then fetches `items`, `halls` and `settings` over REST. `dataMode`: `loading` → `live`, or `error` (an honest message, never invented works). `subscribeLive()` is a hand-written Phoenix WebSocket on `items`: any change reloads the data, so does coming back to the tab.

**Shared rules.** `hallGroups`, `translit`, `fmtSize`, `money`, `plural`, `thumbOf` and `dims` exist both in `index.html` and in the generator, `textKey` both in `index.html` and in `admin.html`: change them together (a check compares the cards and the open halls with the pages of the works and of the halls). The same goes for the neutral text of a painting without a description (`stubDesc` / `stub`).

**Halls.** `hallGroups()`: the order of the table, then halls only items mention, then «Інші роботи»; empty ones are dropped. Labels «|», «||», «|||» read as I, II, III.
- `#halls` is one long wall (`KoStage.Walk`): scrolling down walks sideways inside a pinned screen; swipes and keyboard focus work too. `walkWorks()` picks 4 works per hall on phones and 5 on desktop (the two dearest, then the artist's order), with price and «В кошик». A click on a painting opens its card; only the plate, «+N» and the map open the hall.
- `#hall-<slug>` is one open hall. Its palette is computed from the thumbnails in the browser (`extractPalette`, cached in `localStorage.ko_pal`).
- `hang()` cuts the flat backdrop off a product photo, never the painting: a find that does not match the size in the catalogue is rejected. After adding a new kind of photo, look at the open hall.

**Card, cart, orders.** The card opens paintings, postcards (`p:<id>`) and goods (`b:<id>`); cart lines are `w<id>`, `p<id>`, `b<id>` in `localStorage.ko_cart`, one cart for all open tabs (`syncCart()`). Hidden, sold and price-0 works drop out of the cart. Orders and questions open Telegram with a ready text (or a mail), never the clipboard. «В кошик» adds without opening the cart; the button of a work already there opens it.

**Status.** Sold: a dot instead of the price and «Хочу схожу». Reserved: a ring and «Запитати». «Нове» is automatic for 14 days after `created_at`; the first catalogue (before 2026-10-04) never counts.

**Overlays** (card, photos, cart, phone menu) are dialogs with one history step each (`ovState()`): Back closes them, stepping between works replaces the step. A deep link puts the hall under the card; a painting newer than the snapshot opens when the live data come (`flushHash()`). Gestures are native listeners (`sheetRef`): sideways = next, pull down = close; two fingers or a zoomed page = no gesture. The first child without `aria-hidden` follows the finger, the others fade.

**Languages.** `data-en`, `data-en-label`, `data-en-title`, `data-en-alt` hold the English; `?lang=en` is its own page for search engines (`applyHead()`). A text's key in `settings.texts` is `data-key` (where the same words stand in two places), else `menu:<text>` in the menus, else the original Ukrainian: rewriting a text in `index.html` orphans the artist's edit of it.

**Search engines.** Title, description, Open Graph and JSON-LD stand in the static `<head>` (crawlers run no JS). The generator takes the site's address from `og:url`. On a change of domain update `og:*`, `canonical`, `hreflang`, JSON-LD, `robots.txt`, `404.html` and the info pages. The Etsy address in JSON-LD repeats `settings.etsy_url`. Prices, `sold` and `reserved` go into the work pages and the feed. The pages are tied together for a crawler: «Усі роботи», the sitemap and the page of every work lead to the pages of the halls, the page of a hall leads to its works and to the other halls.

**Order of the menu** is the artist's and differs from the order of the sections on purpose. The menu turns into a burger at 1270 px.

## What moves

`KoScene.add(el, { tick(now, dt) → more?, near(bool), margin, view, gpu, first })` is the only `requestAnimationFrame` loop. It asks only the scenes on screen and sleeps in a hidden tab, under an open dialog (`body` has `overflow: hidden`) and when nothing wants another frame. A slow device gets fewer pixels, not fewer frames (`?stage=hq` turns that off for screenshots).

- At most three WebGL contexts are alive: the first screen, the commission film, one shared by the strokes and the flag. `near(false)` frees a context. Without WebGL2 the picture stays and moves by CSS.
- A picture goes into a canvas as a file (`KoScene.bitmap`, out of the cache), never as an `<img>` of the page: while WebKit is decoding it, it hands over an empty one, and the scene turns black.
- Everything but the first screen waits for `KoScene.whenCalm`.
- **Meadow** (first screen): CSS moves the picture from the first paint, the canvas lies in the same box and starts from the same still picture. The wind is uneven: `PHRASES` in `scene.js` are its gusts and pauses (the first round in order, then at random), `PACE` is the tempo. Between the gusts the stems must come to rest: count all pushes of the springs first, then move the stems. Another painting = `HERO_WORK` + new files in `img/live/`.
- **Band**: a stroke laid by the scroll across the border of two sections; below its line it paints the lower section's background. Settings in `bands()`, 3–4 per page.
- **Walk**, **Dolly** (from the painting back to the whole room, `ROOM_WORK`), **Knife** (a camera over thick paint, way-points in `KNIFE`), **Drift** (two strips of projects), **Flag** (contacts).
- **Header** writes the tone of what lies under the header to `html[data-head]`. A new section needs a `data-tone`.
- Reduced motion: no loop, still pictures, the walk is an ordinary row.
- Pictures of scenes are layers of their own and snap to whole pixels: end them 3 px inside their mask and let shades reach 3 px past them. Check new scenes at `deviceScaleFactor` 1.25 and 1.5.

## Styles

- A section stands on `.on-day` (cream), `.on-night` (navy) or `.on-base` (follows the theme); each sets all ink tokens. Dark is the default theme (static in `<html>`), light only from `localStorage.ko_theme`.
- One class per element (`k-<section>-<n>`, shared `k-eyebrow`, `k-sec-title`, …) in the last block of the `<style>`, which wins over the generic rules: keep it last. Classes of the movers are `s-*`. Only dynamic values are inline.
- Glow: `.dc-frame` and `.dc-glow` paint their own picture blurred behind them, once the `<img>` has loaded (`data-lit`, `initGlow()`): CSS backgrounds are never lazy.
- `.dc-root` uses `overflow-x: clip`; `hidden` breaks the sticky header.
- `.dc-amb` is the light of a painting in its card: full beside the painting, half under the text. It goes where its painting goes: away with it in one column, stays with it in two. A blur under something that changes needs a layer of its own (`will-change: transform`): Safari repaints a piece of it and leaves its edges.
- Small text keeps 4.5:1 on its ground; over a picture or a glow measure the pixels, not the CSS colour. Form fields are 16 px (iOS zooms into smaller ones). Small buttons and links get a touch area of about 44 px: `.dc-hit`, or `--hit` on touch screens.
- No filter, `backdrop-filter`, transform or entrance animation with `both` on an element that scrolls: its `fixed` children (the cross and the light of the card) would leave with the text. The blur of the card is therefore a layer of its own. What enters with `floatIn` is centred by margins: the animation ends with `transform: none`.
- Heights of the screen are written as `calc(N * var(--vh))`, never as a bare `svh`. The same goes for every newer feature next to a `var()` (`color-mix()`, …): an older browser accepts the line and then throws the value away, a second line above it does not help; put the new one into `@supports`.
- Low screens count too: a phone on its side (`max-height: 520px` and `min-aspect-ratio: 1/1`, the last block of the `<style>`), a small phone, a browser inside another app. The card stands in two columns from 641 px and on a phone on its side, its painting stays in sight while the text scrolls; below 640 px of height the cart scrolls as one sheet between its head and the button.

## Checks

```bash
python3 - <<'EOF'
import re
for page, tag, out in (('index.html', r'<script type="text/x-dc"[^>]*>', '/tmp/site.js'), ('admin.html', r'<script>', '/tmp/admin.js')):
    open(out, 'w').write(re.search(tag + r'(.*?)</script>', open(page).read(), re.S).group(1))
EOF
for f in /tmp/site.js /tmp/admin.js scene.js stage.js .github/scripts/work-previews.mjs; do node --check $f; done

node --test .github/tests/*.test.mjs   # about a minute; needs `playwright` and its Chromium
python3 -m http.server 8123            # local preview
```

The tests run a copy of the site against a make-believe Supabase (`base.mjs`: tables, photos, login, live updates, breaks on demand): the robot, the copy of the base, the admin, the ways of a visitor. `BROWSER=firefox` or `webkit` takes another engine. A fixed bug gets a check there first. They do not see how it looks and moves: that stays with the eyes.

Python's HTTPS fails on the owner's Mac: use node or curl for requests.

WebKit is the engine of every iPhone browser: look at the site in it too. `npx playwright install firefox webkit` brings both engines. A cloud session cannot reach that host, there the same builds lie in the official image `mcr.microsoft.com/playwright:v<version>-noble`: unpack `ms-playwright/webkit-*` and `ms-playwright/firefox-*` from its layers, copy the libraries that `ldd` misses from `usr/lib` of the image into `minibrowser-wpe/sys/lib`, then run with `PLAYWRIGHT_BROWSERS_PATH=<folder> PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 BROWSER=webkit`.

Look at a phone (375 px, and on its side: 844 × 390) and a desktop (1440 px), both themes, both languages: open a hall and a painting, close it with Back, cart → order, menu.

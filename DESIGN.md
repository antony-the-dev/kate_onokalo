# Design: Kateryna Onokalo — gallery & shop

The system as it stands (described from `index.html`, `w/*.html` via the generator, `delivery.html` / `privacy.html`, 2026-12-23).
Hallmark and every AI session read this first; pages share it. Change it on purpose — the file is the rule.
Code-level history and reasons live in `AGENTS.md`.

## System
- Genre: editorial — an artist's gallery that also sells; the paintings are the material.
- Shape: one long page (living painting → the artist's phrase → halls as one wall you walk along → living room → commission → completed projects → about → postcards & posters → workshops → collaborations → contact) + a standalone page per painting (`w/<id>.html`, `en/w/`) + info pages.
- Theme: custom, "an evening walk through an exhibition": a bright living painting at the door, coloured hall walls under spotlights, then only two grounds — navy and cream. Dark by default; ☀ turns the commission and the projects cream.
- The buyer's path never waits for an effect: price and «В кошик» stand under every painting on the wall, two buttons and a price label on the first screen.
- Brand (kept at every depth): the navy, the cream wall, terracotta, gold; Cormorant Garamond + Commissioner; the logo «ОНОКАЛО / Kateryna · Fine Art».

## Tokens
Declared on `:root` (light) and `[data-theme="dark"]` (default) in `index.html`'s `<helmet>` style:
```css
:root {                      /* light theme */
  --bg: #E9E4DC;  --cream3: #DCD5C9;                                   /* the wall, frames */
  --ink: #1B1A16;  --ink2: #3B3830;  --ink3: #4A463E;  --ink4: #5A554C;  --ink5: #5F5A52;  --muted: #615C54;
  --navy-bg: #0A1C3B;  --cream-text: #E9E4DC;                          /* buttons and navy bands */
  --terracotta: #9E4317;  --lgold: #C7A17A;                            /* accent; accent on navy */
  /* 2026-12-12: muted / ink5 / terracotta darkened (were #857F74 / #6A655B / #B4501C) so small text
     reaches 4.5:1 on the cream wall; --ldim on navy #908B82 (was #7C766C). Keep new colours ≥ 4.5:1. */
  --ltext: #E4DED4;  --ltext2: #C4BDB2;  --lmut: #9C958A;              /* text on navy bands */
  --border: rgba(27,26,22,.18);
}
[data-theme="dark"] {        /* default */
  --bg: #0A1C3B;  --ink: #E9E4DC;  --ink2: #E7E0D3;  --ink3: #CFC9BC;  --muted: #A39C8D;
  --navy-bg: #E9E4DC;  --cream-text: #0A1C3B;  --terracotta: #E07A4F;  --border: rgba(233,228,220,.3);
}
```
- Grounds: `.on-day` (cream `#E9E4DC`), `.on-night` (navy `#0A1C3B`), `.on-base` (follows the theme) re-declare every ink token for a section. Any new section takes one of the three.
- Hall walls (nowhere else): green `#2F5A55 → #1E3F3C`, oxblood `#8A3A2B → #61261C`, ochre `#946827 → #6B4A1A`, plum `#45406B → #2E2A4C`; text on them `#F3EDE2`.
- The order card is always cream; `.dc-modal` keeps its own palette (re-declared tokens).
- Fonts (`--serif` / `--sans`): display **Cormorant Garamond** 400/500, upright only (no italic since 2026-12-14), body **Commissioner** 400, lining figures. Self-hosted in `fonts/`.
- Type scale in use: h1 clamp(60–170px); section h2 clamp(34–60px); scene titles up to 104px; the phrase clamp(32–72px); item titles 21–24px serif 500 upright (modal 400); body 15–16px, line-height 1.5–1.6; meta 14px; labels/buttons 13.5px sentence case, weight 450, .01em. Caps only in the logo wordmark.
- Container: max-width 1680px, side padding clamp(18px, 4vw, 52px); section padding clamp(48–56px … 100–120px).

## Components
- Primary button: filled `--navy-bg` (cream in dark), `--cream-text`, square corners, 13.5px sentence case weight 450, padding 15×30, min-height 46–48px; hover → terracotta.
- Secondary: 1px `--border` outline, same type and height; hover fills navy.
- Chips & round icon buttons: radius 999px (the only radius on the site), 1px border.
- Section header: eyebrow (13.5px sentence case, untracked, terracotta / gold on navy) → serif h2 (one scale: clamp(34–60px), 400) → optional side text `.dc-aside` (16px, weight 400, `--ink3`), hairline rule under.
- Picture frame `.dc-frame`: fixed 4:5 box, the painting bottom-aligned, never cropped; soft drop shadow.
- Hall wall: plate (hall, count, «Відкрити залу ⟶»), works lit one by one, a label under each — title, technique · size · year, price, «В кошик».
- Gallery label on a scene: cream card `#F4F0E8`, serif title, size · price (or the status).
- Border stroke: a thick stroke from one of the paintings, laid by the scroll where the ground changes. 3–4 per page, never between two equal grounds.
- Palette dabs `.dc-dab`: the brand mark for colour (hall palettes, collaboration offers).
- Overlays: work card / lightbox / cart as dialogs, swipe to close on phones.

## Motion
- Character: calm, expensive, but plainly visible — two frames taken a second apart must differ. One wind for the whole site: slow gusts, never a loop one can catch.
- Material: only Kateryna's paintings and photos of her work. No stock footage, no particles, no paint that is not hers.
- Where: first screen (meadow in the wind), the walk along the halls, pull-back to the living room, the film over thick paint, two strips of projects, the flag; strokes on 3–4 borders. In between — stillness, so texts can be read.
- Edges: a scene melts into its ground (gradient or mask) or ends with a stroke; a cut line is a defect.
- Honesty: the living room is captioned «візуалізація, масштаб умовний».
- Every scene has a still version that is good on its own: `prefers-reduced-motion`, no WebGL, slow network.
- Frozen: no new visual effects without Kateryna's say (ПЛАН.md rule 11).

## Exports
No `tokens.css` yet — the tokens live in `index.html`. Work pages copy the palette in `.github/scripts/work-previews.mjs` (CSS const).

# Design: Kateryna Onokalo — gallery & shop

The system as it stands (described from `index.html`, `w/*.html` via the generator, `delivery.html` / `privacy.html`, 2026-12-11).
Hallmark and every AI session read this first; pages share it. Change it on purpose — the file is the rule.
Code-level history and reasons live in `AGENTS.md`.

## System
- Genre: editorial — an artist's gallery that also sells; the paintings are the material.
- Shape: one long page (hero → halls → postcards & posters → completed projects → about → interior → commission → workshops → collaborations → contact) + a standalone page per painting (`w/<id>.html`, `en/w/`) + info pages.
- Theme: custom, "a quiet gallery wall at dusk" — deep navy by default, a cream light theme on ☀.
- Brand (kept at every depth): the navy, the cream wall, terracotta, gold; Cormorant Garamond + Commissioner; the logo «ОНОКАЛО / Kateryna · Fine Art».

## Tokens
Declared on `:root` (light) and `[data-theme="dark"]` (default) in `index.html`'s `<helmet>` style:
```css
:root {                      /* light theme */
  --bg: #E9E4DC;  --cream2: #E3DDD3;  --cream3: #DCD5C9;               /* the wall, bands, frames */
  --ink: #1B1A16;  --ink2: #3B3830;  --ink3: #4A463E;  --ink4: #5A554C;  --ink5: #5F5A52;  --muted: #615C54;
  --navy-bg: #0A1C3B;  --cream-text: #E9E4DC;                          /* buttons and navy bands */
  --terracotta: #9E4317;  --lgold: #C7A17A;                            /* accent; accent on navy */
  /* 2026-12-12: muted / ink5 / terracotta darkened (were #857F74 / #6A655B / #B4501C) so small text
     reaches 4.5:1 on the cream wall; --ldim on navy #908B82 (was #7C766C). Keep new colours ≥ 4.5:1. */
  --ltext: #E4DED4;  --ltext2: #C4BDB2;  --lmut: #9C958A;              /* text on navy bands */
  --border: rgba(27,26,22,.18);
}
[data-theme="dark"] {        /* default */
  --bg: #0A1C3B;  --cream2: #0F2340;  --ink: #E9E4DC;  --ink2: #E7E0D3;  --ink3: #CFC9BC;  --muted: #A39C8D;
  --navy-bg: #E9E4DC;  --cream-text: #0A1C3B;  --terracotta: #E07A4F;  --border: rgba(233,228,220,.3);
}
```
- `#order` (form) and `.dc-modal` keep a light palette inside the dark theme (re-declared tokens).
- Fonts: `--` none yet — faces are written inline: display **Cormorant Garamond** 400/500, upright only (no italic since 2026-12-14), body **Commissioner** 400, lining figures. Self-hosted in `fonts/`.
- Type scale in use: h1 clamp(46–108px); section h2 clamp(28–46px) / clamp(30–54px); item titles 21–24px serif 500 upright (modal 400); body 15–16px, line-height 1.5–1.6; meta 14px; labels/buttons 13.5px sentence case, weight 450, .01em. Caps only in the logo wordmark.
- Container: max-width 1680px, side padding clamp(18px, 4vw, 52px); section padding clamp(48–56px … 100–120px).

## Components
- Primary button: filled `--navy-bg` (cream in dark), `--cream-text`, square corners, 13.5px sentence case weight 450, padding 15×30, min-height 46–48px; hover → terracotta.
- Secondary: 1px `--border` outline, same type and height; hover fills navy.
- Chips & round icon buttons: radius 999px (the only radius on the site), 1px border.
- Section header: eyebrow (13.5px sentence case, untracked, terracotta / gold on navy) → serif h2 (one scale: clamp(34–60px), 400) → optional side text `.dc-aside` (16px, weight 400, `--ink3`), hairline rule under.
- Dark theme (default): all bands navy (`#0A1C3B` / `#0F2340`); only the commission card is light.
- Picture frame `.dc-frame`: fixed 4:5 box, the painting bottom-aligned, never cropped; soft drop shadow.
- Hall card: caption «Зала I · 8 картин», the cover with two works stacked behind, «Відкрити залу ⟶».
- Palette dabs `.dc-dab`: the brand mark for colour (hall palettes, collaboration offers).
- Overlays: work card / lightbox / cart as dialogs, swipe to close on phones.

## Motion
- Character: calm. Scroll-driven only (`animation-timeline`), transform/opacity; hero «living water» (WebGL) and section titles that come into focus. Everything off under `prefers-reduced-motion`.
- Frozen: no new visual effects without Kateryna's say (ПЛАН.md rule 11).

## Exports
No `tokens.css` yet — the tokens live in `index.html`. Work pages copy the palette in `.github/scripts/work-previews.mjs` (CSS const).

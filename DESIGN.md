# Design: Kateryna Onokalo, gallery and shop

Read this before changing the look; the site, the work pages (`w/*.html`, made by the generator) and the info pages share it.

## System
- An evening walk through an exhibition: a bright living painting at the door, coloured hall walls under spotlights, then two grounds, navy and cream. The paintings are the material.
- One long page: living painting → the artist's phrase → halls as one wall you walk along → living room → commission → completed projects → about → postcards & posters → workshops → collaborations → contact. Plus a page per painting and the info pages.
- Dark by default; ☀ turns the commission and the projects cream.
- The buyer's path never waits for an effect: price and «В кошик» stand under every painting on the wall, a price label and two buttons on the first screen.
- Constant everywhere: the navy, the cream wall, terracotta, gold; Cormorant Garamond + Commissioner; the logo «ОНОКАЛО / Kateryna · Fine Art».

## Tokens
Declared in the `<helmet>` style of `index.html`; the generator has its own copy of the palette (`CSS`).
```css
:root {                      /* light theme */
  --bg: #E9E4DC;  --cream3: #DCD5C9;                                   /* the wall, frames */
  --ink: #1B1A16;  --ink2: #3B3830;  --ink3: #4A463E;  --ink4: #5A554C;  --ink5: #5F5A52;  --muted: #615C54;
  --navy-bg: #0A1C3B;  --cream-text: #E9E4DC;                          /* buttons and navy bands */
  --terracotta: #9E4317;  --lgold: #C7A17A;                            /* accent; accent on navy */
  --ltext: #E4DED4;  --ltext2: #C4BDB2;  --lmut: #9C958A;              /* text on navy bands */
  --border: rgba(27,26,22,.18);
}
[data-theme="dark"] {        /* default */
  --bg: #0A1C3B;  --ink: #E9E4DC;  --ink2: #E7E0D3;  --ink3: #CFC9BC;  --muted: #A39C8D;
  --navy-bg: #E9E4DC;  --cream-text: #0A1C3B;  --terracotta: #E07A4F;  --border: rgba(233,228,220,.3);
}
```
- Small text keeps 4.5:1 on its ground.
- Grounds: `.on-day` (cream), `.on-night` (navy), `.on-base` (follows the theme) set every ink token of a section. A new section takes one of the three.
- Hall walls, nowhere else: green `#2F5A55 → #1E3F3C`, oxblood `#8A3A2B → #61261C`, ochre `#946827 → #6B4A1A`, plum `#45406B → #2E2A4C`; text on them `#F3EDE2`.
- The order card is always cream; `.dc-modal` has its own palette.
- Type: display Cormorant Garamond 400/500, body Commissioner 400, upright only, lining figures. h1 clamp(60–170px); section h2 clamp(34–60px); scene titles up to 104px; the phrase clamp(32–72px); titles of works 21–24px serif 500; body 15–16px, line-height 1.5–1.6; meta 14px; labels and buttons 13.5px sentence case, weight 450, .01em. Capitals only in the logo.
- Container 1680px, side padding clamp(18px, 4vw, 52px); section padding clamp(48–56px … 100–120px).

## Components
- Primary button: filled `--navy-bg` (cream in dark), square corners, padding 15×30, min-height 46–48px; hover → terracotta. Secondary: 1px `--border` outline, same type and height; hover fills navy.
- Chips and round icon buttons: radius 999px, the only radius on the site.
- Section header: eyebrow → serif h2 → optional side text `.dc-aside`, a hairline under it.
- Picture frame `.dc-frame`: a 4:5 box, the painting stands on its lower edge, never cropped; a soft glow of the painting's own colours around it.
- Hall wall: a plate (hall, count, «Відкрити залу ⟶»), works lit one by one, a label under each: title, technique · size · year, price, «В кошик».
- Gallery label on a scene: cream card `#F4F0E8`, serif title, size · price (or the status).
- Border stroke: a thick stroke from one of the paintings where the ground changes. 3–4 per page, never between two equal grounds.
- Palette dabs `.dc-dab`: the sign for colour (hall palettes, collaboration offers).
- Work card, photos and cart are dialogs; on phones a swipe closes them.

## Motion
- Calm but plainly visible: two frames a second apart must differ. One wind for the whole site, uneven as a real one: weak and strong gusts, a calm between them, no loop one can catch.
- Only Kateryna's paintings and photos of her work: no stock footage, no particles, no paint that is not hers.
- Between the scenes there is stillness, so texts can be read.
- A scene melts into its ground or ends with a stroke; a cut line is a defect.
- The living room is captioned «візуалізація, масштаб умовний».
- Every scene has a still version that is good on its own: reduced motion, no WebGL, slow network.
- No new effects without Kateryna's say.

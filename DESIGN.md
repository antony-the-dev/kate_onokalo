---
version: alpha
name: Kateryna Onokalo
description: Gallery and shop of a painter. An evening walk through an exhibition on two grounds, navy and cream; the paintings are the material.
colors:
  primary: "#0A1C3B"
  secondary: "#E9E4DC"
  tertiary: "#9E4317"
  day:
    ground: "#E9E4DC"
    ink: "#1B1A16"
    text: "#3B3830"
    muted: "#615C54"
    accent: "#9E4317"
    line: "rgba(27,26,22,.18)"
  night:
    ground: "#0A1C3B"
    ink: "#E9E4DC"
    text: "#C4BDB2"
    muted: "#A39C8D"
    accent: "#E88F66"
    gold: "#C7A17A"
    line: "rgba(233,228,220,.3)"
  work-card:
    text: "#D4CDC2"
    label: "#C4BDB2"
    gold: "#DDBA92"
  walls:
    text: "#F3EDE2"
    green: "#2F5A55"
    green-low: "#1E3F3C"
    oxblood: "#8A3A2B"
    oxblood-low: "#61261C"
    ochre: "#8C6124"
    ochre-low: "#6B4A1A"
    plum: "#45406B"
    plum-low: "#2E2A4C"
  gallery-label: "#F4F0E8"
  order-card: "#F0EBE1"
typography:
  work-title:
    fontFamily: Cormorant Garamond
    fontSize: 23px
    fontWeight: 500
    lineHeight: 1.15
  price:
    fontFamily: Cormorant Garamond
    fontSize: 25px
    fontWeight: 500
    lineHeight: 1.05
  body:
    fontFamily: Commissioner
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  meta:
    fontFamily: Commissioner
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: Commissioner
    fontSize: 13.5px
    fontWeight: 450
    lineHeight: 1.4
    letterSpacing: 0.01em
  note:
    fontFamily: Commissioner
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  sm:
    display:
      fontFamily: Cormorant Garamond
      fontSize: 60px
      fontWeight: 500
      lineHeight: 0.88
      letterSpacing: -0.025em
    scene:
      fontFamily: Cormorant Garamond
      fontSize: 42px
      fontWeight: 400
      lineHeight: 1.05
    section:
      fontFamily: Cormorant Garamond
      fontSize: 34px
      fontWeight: 400
      lineHeight: 1.1
  lg:
    display:
      fontFamily: Cormorant Garamond
      fontSize: 135px
      fontWeight: 500
      lineHeight: 0.88
      letterSpacing: -0.025em
    scene:
      fontFamily: Cormorant Garamond
      fontSize: 92px
      fontWeight: 400
      lineHeight: 1.05
    section:
      fontFamily: Cormorant Garamond
      fontSize: 60px
      fontWeight: 400
      lineHeight: 1.1
rounded:
  none: 0px
  label: 2px
  full: 999px
spacing:
  container: 1680px
  touch: 44px
  sm:
    side: 18px
    section: 48px
  lg:
    side: 52px
    section: 100px
motion:
  state-change:
    duration: 300ms
    delay: 50ms
    timingFunction: ease
  reveal:
    duration: 900ms
    delay: 0ms
    timingFunction: cubic-bezier(.2,.7,.2,1)
  glow:
    duration: 900ms
    delay: 0ms
    timingFunction: ease
components:
  button-on-day:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.day.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: 48px
  button-on-night:
    backgroundColor: "{colors.night.ink}"
    textColor: "{colors.night.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: 48px
  gallery-label:
    backgroundColor: "{colors.gallery-label}"
    textColor: "{colors.day.ink}"
    typography: "{typography.work-title}"
    rounded: "{rounded.none}"
  wall-green:
    backgroundColor: "{colors.walls.green}"
    textColor: "{colors.walls.text}"
  wall-oxblood:
    backgroundColor: "{colors.walls.oxblood}"
    textColor: "{colors.walls.text}"
  wall-ochre:
    backgroundColor: "{colors.walls.ochre}"
    textColor: "{colors.walls.text}"
  wall-plum:
    backgroundColor: "{colors.walls.plum}"
    textColor: "{colors.walls.text}"
  round-button:
    backgroundColor: "{colors.night.ground}"
    textColor: "{colors.night.ink}"
    rounded: "{rounded.full}"
    size: 46px
---

# Design: Kateryna Onokalo, gallery and shop

Read this before changing the look; the site, the work pages (`w/*.html`, made by the generator) and the info pages share it.
The tokens live in the `<helmet>` style of `index.html`; the generator and the info pages keep a copy of the palette. `sm` is a phone, `lg` a 1440 px screen, sizes in between grow with the width.

## Overview

- An evening walk through an exhibition: a bright living painting at the door, coloured hall walls under spotlights, then two grounds, navy and cream. The paintings are the material.
- One long page: living painting → the artist's phrase → halls as one wall you walk along → living room → commission → completed projects → about → postcards & posters → workshops → collaborations → contact. Plus a page per painting and the info pages.
- The buyer's path never waits for an effect: price and «В кошик» stand under every painting on the wall, a price label and two buttons on the first screen.
- Constant everywhere: the navy, the cream wall, terracotta, gold; Cormorant Garamond + Commissioner; the logo «ОНОКАЛО / Kateryna · Fine Art».

## Colors

- **Navy** is the night ground and the button on cream, **cream** the day ground and the button on navy, **terracotta** the only accent, **gold** its quiet twin on navy.
- Dark is the default; ☀ turns the commission and the projects cream. `.on-day` (cream), `.on-night` (navy) and `.on-base` (follows the theme) set every ink token of a section; a new section takes one of the three.
- The wall colours belong to the halls and nowhere else; each goes down to its `-low` twin. The order card is always cream.
- Small text keeps 4.5:1 on what really lies under it, a photo or a light included.

## Typography

- Display and titles are Cormorant Garamond, everything else Commissioner. Upright only, lining figures, sentence case; capitals only in the logo.
- The first screen clamp(60px, 9.4vw, 170px); scene titles up to 104px; section titles clamp(34px, 4.2vw, 60px); the phrase clamp(32px, 4.3vw, 72px); lead texts clamp(20px, 1.7vw, 25px).
- Nothing that is read is smaller than 13px (the logo's second line and the figure in the cart are signs). Lines hold up to about 75 characters.
- Arrows, cross, tick, sun and moon are glyphs of our own (`fonts/signs.woff2`) in the stroke of Commissioner: type the character, never an emoji or another icon set.

## Layout

- One centred container, side padding clamp(18px, 4vw, 52px), section padding clamp(48px, 7vw, 100px) and up to 130px around large scenes.
- Section header: eyebrow → serif h2 → optional side text `.dc-aside`, a hairline under it.
- Anything one taps answers in a field of about 44px, even when it looks smaller.

## Elevation & Depth

- Depth is light, not shadow: a soft glow of the painting's own colours around its frame, spotlights on the hall walls, the light a painting throws into its card. It is full beside the painting and half as strong under text.
- A glow never shows an edge and never lies over text.

## Shapes

- Straight corners. A full radius only for chips and round icon buttons, 2px on the buttons of the scenes.
- A painting is never cropped or stretched. Frame `.dc-frame`: a 4:5 box, the painting stands on its lower edge.

## Motion

- Calm but plainly visible: two frames a second apart must differ. One wind for the whole site, uneven as a real one: weak and strong gusts, a calm between them, no loop one can catch.
- Only Kateryna's paintings and photos of her work: no stock footage, no particles, no paint that is not hers.
- Between the scenes there is stillness, so texts can be read.
- A scene melts into its ground or ends with a stroke; a cut line is a defect.
- Every scene has a still version that is good on its own: reduced motion, no WebGL, slow network.

## Voice & Content Strategy

- The artist speaks for herself: first person, warm and plain, no exclamation marks, no selling words.
- Buttons name what happens: «В кошик», «Оформити в Telegram», «Відкрити залу ⟶».
- Prices «2 500 ₴», sizes «40 × 40 см»; without a price «Запитати».
- An honest message instead of invented works when the catalogue does not load. The living room is captioned «візуалізація, масштаб умовний».
- Every text exists in Ukrainian and in English.

## Components

- Button: filled, hover → terracotta. The second one: a 1px outline, same type and height, hover fills it.
- Hall wall: a plate (hall, count, «Відкрити залу ⟶»), works lit one by one, a label under each: title, technique · size · year, price, «В кошик».
- Gallery label on a scene: a cream card, serif title, size · price (or the status).
- Border stroke: a thick stroke from one of the paintings where the ground changes. 3–4 per page, never between two equal grounds.
- Palette dabs `.dc-dab`: the sign for colour (hall palettes, collaboration offers).
- Work card, photos and cart are dialogs; on phones a swipe closes them. The close button stands on a navy disc: it lies on photos, light ones too.

## Do's and Don'ts

- Do look at every change on a phone and on a laptop, in both themes and both languages.
- Do measure text over a picture by its pixels: the CSS colour under it says nothing.
- Don't add an effect without Kateryna's say.
- Don't bring in a third typeface, italics, wide-spaced capitals or grey text on a light painting.

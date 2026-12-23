#!/usr/bin/env python3
"""Draws fonts/signs.woff2: the arrows, the cross, the sun and the moon of the site, in the stroke of Commissioner.

The fonts of the site have none of these signs, so every device took them from a font of its own (an iPhone shows ☀ and ↗
as coloured emoji). fonts/fonts.css adds the file to the Commissioner family, so the texts need no markup for it.

Run from the repo root:  pip install fonttools brotli && python3 .github/scripts/signs-font.py
A new sign = a line in SIGNS + its code in unicode-range (fonts/fonts.css and fetch-fonts.mjs).
"""
from math import acos, atan2, cos, hypot, pi, sin

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM, ASCENT, DESCENT = 2000, 2034, -412  # as Commissioner
STROKE = 140
TEXT, BOX = 724, 811  # the middle of a sign: among capitals; alone in a round button


def line(*pts, t=STROKE):
    """A stroke of thickness t along the points, straight ends, mitred corners."""
    def side(s):
        out = []
        for i, (x, y) in enumerate(pts):
            n = []
            for (ax, ay), (bx, by) in ([(pts[i - 1], pts[i])] if i else []) + ([(pts[i], pts[i + 1])] if i < len(pts) - 1 else []):
                d = hypot(bx - ax, by - ay)
                n.append((-(by - ay) / d, (bx - ax) / d))
            mx, my = sum(v[0] for v in n) / len(n), sum(v[1] for v in n) / len(n)
            k = s * t / 2 / (mx * mx + my * my)
            out.append((x + mx * k, y + my * k))
        return out
    return [(p, None) for p in side(1) + side(-1)[::-1]]


def arc(cx, cy, r, a, b, n=8):
    """Points of an arc from angle a to b: each with the control point of the curve that leads to it."""
    s = (b - a) / n
    return [((cx + r * cos(a + s * i), cy + r * sin(a + s * i)),
             None if not i else (cx + r / cos(s / 2) * cos(a + s * (i - .5)), cy + r / cos(s / 2) * sin(a + s * (i - .5)))) for i in range(n + 1)]


def arrow(x0, x1, y, h=470):
    return [line((x0, y), (x1 - 40, y)), line((x1 - h, y + h), (x1, y), (x1 - h, y - h))]


def turn(shapes, f):
    return [[(f(*p), c and f(*c)) for p, c in s] for s in shapes]


def moon():
    # the outer circle minus a smaller one shifted up and to the right
    (cx, cy, r), (dx, dy, q) = (740, BOX, 640), (1000, BOX + 170, 560)
    d, a = hypot(dx - cx, dy - cy), atan2(dy - cy, dx - cx)
    u, v = acos((d * d + r * r - q * q) / (2 * d * r)), acos((d * d + q * q - r * r) / (2 * d * q))
    return [arc(cx, cy, r, a + u, a + 2 * pi - u, 12) + arc(dx, dy, q, a + pi + v, a + pi - v, 8)[1:]]


def sun(c=900):
    return [arc(c, BOX, 330, 0, 2 * pi)] + [line(*[(c + k * cos(i * pi / 4), BOX + k * sin(i * pi / 4)) for k in (520, 830)], t=130) for i in range(8)]


long, short = arrow(110, 2240, TEXT), arrow(120, 1380, TEXT)
SIGNS = {  # sign: (advance, shapes)
    '⟶': (2350, long), '⟵': (2350, turn(long, lambda x, y: (2350 - x, y))),
    '→': (1500, short), '←': (1500, turn(short, lambda x, y: (1500 - x, y))),
    '↑': (1300, turn(short, lambda x, y: (y - TEXT + 650, x - 30))), '↓': (1300, turn(short, lambda x, y: (y - TEXT + 650, 1420 - x))),
    '↗': (1350, [line((200, 260), (1090, 1150)), line((420, 1170), (1110, 1170), (1110, 480))]),
    '✕': (1400, [line((200, BOX - 500), (1200, BOX + 500)), line((200, BOX + 500), (1200, BOX - 500))]),
    '✓': (1560, [line((190, 700), (590, 300), (1390, 1120), t=150)]),
    '☰': (1700, [line((90, BOX + d), (1610, BOX + d)) for d in (510, 0, -510)]),
    '▾': (1500, [[((120, 1080), None), ((1380, 1080), None), ((750, 360), None)]]),
    '▴': (1500, [[((120, 360), None), ((1380, 360), None), ((750, 1080), None)]]),
    '☀': (1800, sun()), '☾': (1500, moon()),
}


def draw(shapes):
    pen = TTGlyphPen(None)
    for s in shapes:
        area = sum(a[0][0] * b[0][1] - b[0][0] * a[0][1] for a, b in zip(s, s[1:] + s[:1]))
        if area > 0:  # every contour runs clockwise, so overlapping strokes add up
            s = [(s[i][0], s[i + 1][1] if i + 1 < len(s) else s[0][1]) for i in range(len(s) - 1, -1, -1)]
        pen.moveTo(tuple(map(round, s[0][0])))
        for p, c in s[1:]:
            pen.qCurveTo(tuple(map(round, c)), tuple(map(round, p))) if c else pen.lineTo(tuple(map(round, p)))
        pen.closePath()
    return pen.glyph()


names = {ch: 'uni%04X' % ord(ch) for ch in SIGNS}
font = FontBuilder(UPM, isTTF=True)
font.setupGlyphOrder(['.notdef', *names.values()])
font.setupCharacterMap({ord(ch): n for ch, n in names.items()})
font.setupGlyf({'.notdef': TTGlyphPen(None).glyph(), **{names[ch]: draw(s) for ch, (_, s) in SIGNS.items()}})
glyf = font.font['glyf']
font.setupHorizontalMetrics({'.notdef': (1000, 0), **{names[ch]: (w, glyf[names[ch]].xMin) for ch, (w, _) in SIGNS.items()}})
font.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)
font.setupOS2(version=4, sTypoAscender=ASCENT, sTypoDescender=DESCENT, sTypoLineGap=0, usWinAscent=2424, usWinDescent=586, sxHeight=988, sCapHeight=1426, fsSelection=1 << 7 | 1 << 6)
font.setupNameTable({'familyName': 'Onokalo Signs', 'styleName': 'Regular'})
font.setupPost(keepGlyphNames=False)
font.font['head'].created = font.font['head'].modified = 3849000000  # fixed: the same drawing gives the same file
font.font.recalcTimestamp = False
font.font.flavor = 'woff2'
font.save('fonts/signs.woff2')
print(len(SIGNS), 'signs written to fonts/signs.woff2')

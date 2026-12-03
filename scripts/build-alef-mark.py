"""Builds the outlines of the Ingleezy alef mark (the إ that stands in for the
"i" in the wordmark, the app icon and the loading mark).

The alef bar is Inter Tight's own "l" at weight 800, so it matches the
wordmark's stems exactly. The hamza below is Readex Pro's U+0655 at weight 700,
scaled by the ratio of the two alef heights (and HAMZA_SCALE), hanging where
Readex hangs it below the baseline but centred under the stem: Readex sets it
a little to the left, which in a logo reads as a mistake. Readex's strokes
come out about 9% lighter than Inter Tight 800
at that scale, so consumers stroke the hamza by HAMZA_STROKE units in the same
colour to even the weight.

Output: JSON on stdout with the two SVG path strings in Inter Tight font
units (2048 per em, y down, baseline at 0), the advance width, and the
stroke. src/components/brand/alefMark.ts holds the result; rerun this and
paste it there if either font changes, then run scripts/render-brand-icons.mjs
and scripts/render-og-image.mjs, which read alefMark.ts for the app icon,
favicon, PWA icons and share card.

Needs: pip install fonttools brotli
Run:   python scripts/build-alef-mark.py
"""
import json
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

HAMZA_STROKE = 30  # font units, added around the hamza outline (15 per side)
HAMZA_SCALE = 1.1  # a touch larger than Readex's own, so it survives small sizes

inter = instancer.instantiateVariableFont(
    TTFont("public/fonts/v2/inter-tight-400-900-latin.woff2"), {"wght": 800})
readex = instancer.instantiateVariableFont(
    TTFont("public/fonts/v2/readex-pro-160-700-arabic.woff2"), {"wght": 700})

igs, rgs = inter.getGlyphSet(), readex.getGlyphSet()


def bounds(gs, name):
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    return bp.bounds


lx0, ly0, lx1, ly1 = bounds(igs, "l")
ay0, ay1 = bounds(rgs, "uni0627")[1::2]
# Where Readex places the hamza below its alef inside U+0625.
offset = next(c for c in readex["glyf"]["uni0625"].components if c.glyphName == "uni0655")

s = (ly1 - ly0) / (ay1 - ay0)
icx = (lx0 + lx1) / 2

alef_pen = SVGPathPen(igs)
igs["l"].draw(TransformPen(alef_pen, (1, 0, 0, -1, 0, 0)))  # flip y for SVG

hb = bounds(rgs, "uni0655")
hs = s * HAMZA_SCALE
hcx = (hb[0] + hb[2]) / 2
top = hb[3] + offset.y  # the hamza's top, in Readex units (below the baseline)
hamza_pen = SVGPathPen(rgs)
# Readex units -> Inter units: centred on the Inter stem, its top kept at the
# same distance below the baseline as in Readex, y flipped for SVG.
t = (hs, 0, 0, -hs, icx - hcx * hs, -(top * s) + (hb[3]) * hs)
rgs["uni0655"].draw(TransformPen(hamza_pen, t))

print(json.dumps({
    "advance": inter["hmtx"]["l"][0],
    "alef": alef_pen.getCommands(),
    "hamza": hamza_pen.getCommands(),
    "hamzaStroke": HAMZA_STROKE,
    "hamzaBottom": round(-(top * s) + (hb[3] - hb[1]) * hs + HAMZA_STROKE / 2),
    "ascender": inter["OS/2"].sTypoAscender,
    "unitsPerEm": inter["head"].unitsPerEm,
}, indent=1))

"""Writes ColorCases.ttf and ColorStrikes.ttf, the degenerate color glyph fixtures for
fonts/color_case_tests.silk, next to this script.

Run with fontTools installed (`pip install fonttools`):
  python3 fonts/fixtures/color/generate_color_cases.py
ColorCases.ttf holds COLR version 1 graphs at the renderer's limits (depth, node budget,
cycles, degenerate gradients and transforms, every composite mode) and version 0 layer
lists with missing and empty layers. ColorStrikes.ttf has CBDT strikes where the closest
strike lacks a glyph. color-cases.txt holds what the original Silk font-raster draws for them.
"""
import os
import struct
import zlib
from fontTools.ttLib.tables.DefaultTable import DefaultTable
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.ttLib.tables import otTables as ot
P = ot.PaintFormat

def square(x0, y0, x1, y1):
    pen = TTGlyphPen(None)
    pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
    return pen.glyph()

def tri():
    pen = TTGlyphPen(None)
    pen.moveTo((100, 0)); pen.qCurveTo((500, 1200), (900, 0)); pen.closePath()
    return pen.glyph()

def glyph(name, paint): return {"Format": P.PaintGlyph, "Glyph": name, "Paint": paint}
def solid(i, a=1.0): return {"Format": P.PaintSolid, "PaletteIndex": i, "Alpha": a}
def line(stops, extend="pad"):
    return {"Extend": extend, "ColorStop": [{"StopOffset": o, "PaletteIndex": i, "Alpha": a} for o, i, a in stops]}
two = [(0.0, 0, 1.0), (1.0, 1, 1.0)]
def linear(x0, y0, x1, y1, x2, y2, stops=two, extend="pad"):
    return {"Format": P.PaintLinearGradient, "ColorLine": line(stops, extend), "x0": x0, "y0": y0, "x1": x1, "y1": y1, "x2": x2, "y2": y2}
def radial(x0, y0, r0, x1, y1, r1, stops=two, extend="pad"):
    return {"Format": P.PaintRadialGradient, "ColorLine": line(stops, extend), "x0": x0, "y0": y0, "r0": r0, "x1": x1, "y1": y1, "r1": r1}
def sweep(cx, cy, a, b, stops=two, extend="pad"):
    return {"Format": P.PaintSweepGradient, "ColorLine": line(stops, extend), "centerX": cx, "centerY": cy, "startAngle": a, "endAngle": b}
def translate(dx, dy, p): return {"Format": P.PaintTranslate, "dx": dx, "dy": dy, "Paint": p}
def transform(m, p): return {"Format": P.PaintTransform, "Transform": dict(zip(["xx","yx","xy","yy","dx","dy"], m)), "Paint": p}
def colrglyph(n): return {"Format": P.PaintColrGlyph, "Glyph": n}
def layers(ps): return {"Format": P.PaintColrLayers, "Layers": ps}
def composite(mode, src, dst): return {"Format": P.PaintComposite, "CompositeMode": mode, "SourcePaint": src, "BackdropPaint": dst}

def nest(n, p):
    for _ in range(n): p = translate(0, 0, p)
    return p

paints = {}
v0 = {}
clips = {}
paints["deep62"] = glyph("square", nest(62, solid(0)))
paints["deep64"] = glyph("square", nest(64, solid(0)))
paints["deep70"] = glyph("square", nest(70, solid(0)))
paints["cycle"] = layers([glyph("square", solid(1)), colrglyph("cycle")])
paints["cycleA"] = colrglyph("cycleB")
paints["cycleB"] = layers([glyph("left", solid(2)), colrglyph("cycleA")])
paints["hundred"] = layers([glyph("square", solid(i % 3, 0.5)) for i in range(150)])
paints["budget"] = layers([colrglyph("hundred") for _ in range(150)])
paints["small"] = layers([colrglyph("hundred") for _ in range(100)])
paints["stops300"] = glyph("square", linear(0, 0, 1000, 0, 0, 1000, [(i / 299.0, i % 3, 1.0) for i in range(300)]))
paints["unsorted"] = glyph("square", linear(0, 0, 1000, 0, 0, 1000, [(0.8, 0, 1.0), (0.2, 1, 1.0), (0.5, 2, 0.5), (0.5, 0, 1.0)]))
paints["emptyline"] = layers([glyph("square", solid(2)), glyph("left", linear(0, 0, 1000, 0, 0, 1000, []))])
paints["samepoint"] = glyph("square", linear(300, 300, 300, 300, 0, 1000))
paints["collinear"] = glyph("square", linear(0, 0, 1000, 1000, 0, 0))
paints["samestops"] = glyph("square", linear(0, 0, 1000, 0, 0, 1000, [(0.5, 0, 1.0), (0.5, 1, 0.5), (0.5, 2, 1.0)]))
paints["onestop"] = glyph("square", radial(500, 500, 0, 500, 500, 500, [(0.3, 1, 0.7)]))
paints["singular"] = glyph("square", transform([0, 0, 0, 0, 0, 0], sweep(500, 500, 0, 360)))
paints["singularlin"] = glyph("square", transform([1, 1, 1, 1, 0, 0], linear(0, 0, 1000, 0, 0, 1000)))
paints["skew90"] = glyph("square", {"Format": P.PaintSkew, "xSkewAngle": 90.0, "ySkewAngle": 0.0, "Paint": linear(0, 0, 1000, 0, 0, 1000)})
paints["skewclip"] = {"Format": P.PaintSkewAroundCenter, "xSkewAngle": 30.0, "ySkewAngle": -15.0, "centerX": 500, "centerY": 500, "Paint": glyph("tri", solid(0))}
paints["emptyclip"] = layers([glyph("empty", solid(0)), glyph("left", solid(1))])
paints["unclipped"] = solid(0)
paints["unclipped2"] = layers([glyph("left", solid(1)), solid(0, 0.5)])
paints["inverted"] = glyph("square", solid(1))
clips["inverted"] = (900, 900, 100, 100)
paints["clipped"] = glyph("square", radial(200, 200, 50, 700, 600, 600, two, "reflect"))
clips["clipped"] = (100, -50, 800, 700)
paints["huge"] = transform([50, 0, 0, 50, 0, 0], glyph("square", solid(0)))
paints["wide"] = {"Format": P.PaintScaleAroundCenter, "scaleX": 1.9, "scaleY": 0.5, "centerX": 500, "centerY": 500, "Paint": glyph("tri", solid(1))}
paints["radialrep"] = glyph("square", radial(400, 400, 300, 600, 500, 50, [(0.0, 0, 1.0), (0.4, 1, 0.3), (1.0, 2, 1.0)], "repeat"))
paints["radialout"] = glyph("square", radial(0, 0, 100, 900, 900, 200, two, "pad"))
paints["sweeprep"] = glyph("square", sweep(400, 600, 30, 120, [(0.0, 0, 1.0), (0.5, 1, 0.6), (1.0, 2, 1.0)], "repeat"))
paints["sweepref"] = glyph("square", sweep(500, 500, 270, 90, two, "reflect"))
paints["sweepzero"] = glyph("square", sweep(500, 500, 45, 45, two))
paints["rotated"] = {"Format": P.PaintRotateAroundCenter, "angle": 33.0, "centerX": 500, "centerY": 500, "Paint": glyph("tri", linear(0, 0, 1000, 300, 200, 1000, two, "reflect"))}
modes = ["clear", "src", "dest", "src_over", "dest_over", "src_in", "dest_in", "src_out", "dest_out", "src_atop", "dest_atop", "xor", "plus",
         "screen", "overlay", "darken", "lighten", "color_dodge", "color_burn", "hard_light", "soft_light", "difference", "exclusion", "multiply",
         "hsl_hue", "hsl_saturation", "hsl_color", "hsl_luminosity"]
for m in modes:
    paints["mode_" + m] = composite(m, glyph("tri", radial(500, 400, 0, 500, 400, 600, [(0.0, 0, 0.8), (1.0, 1, 0.4)])),
                                    glyph("square", linear(0, 0, 1000, 0, 0, 1000, [(0.0, 2, 1.0), (1.0, 0, 0.6)])))
paints["nested"] = composite("multiply", composite("xor", glyph("left", solid(1, 0.7)), glyph("tri", solid(2))), glyph("square", solid(0, 0.5)))
paints["fg"] = glyph("tri", solid(0xFFFF, 0.8))
paints["badpal"] = glyph("tri", solid(40, 1.0))
v0["layered"] = [("square", 0), ("tri", 1), ("left", 0xFFFF), ("empty", 2), ("left", 2)]
v0["onlyempty"] = [("empty", 0)]
v0["fgonly"] = [("tri", 0xFFFF), ("tri", 70)]
v0["big"] = [("square", 0), ("bigbox", 1)]

names = [".notdef", "square", "left", "tri", "empty", "bigbox"] + list(paints) + list(v0) + ["zero", "far"]
pens = {n: square(0, 0, 1000, 1000) for n in names}
pens[".notdef"] = TTGlyphPen(None).glyph()
pens["empty"] = TTGlyphPen(None).glyph()
pens["left"] = square(0, 0, 500, 1000)
pens["tri"] = tri()
pens["bigbox"] = square(-16000, -16000, 16000, 16000)
pens["huge"] = square(0, 0, 400, 1000)
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap({0x41 + i: n for i, n in enumerate(names[1:])})
fb.setupGlyf(pens)
fb.setupHorizontalMetrics({n: (1000, 0) for n in names})
fb.setupHorizontalHeader(ascent=1000, descent=0)
fb.setupNameTable({"familyName": "Color Cases", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=0)
fb.setupPost()
colr = buildCOLR(dict(v0, **paints), glyphMap=fb.font.getReverseGlyphMap(), clipBoxes=clips)
t = colr.table
recs = t.BaseGlyphRecordArray.BaseGlyphRecord
z = ot.BaseGlyphRecord(); z.BaseGlyph = "zero"; z.FirstLayerIndex = 0; z.NumLayers = 0
far = ot.BaseGlyphRecord(); far.BaseGlyph = "far"; far.FirstLayerIndex = 3; far.NumLayers = 60
recs.append(z); recs.append(far)
gm = fb.font.getReverseGlyphMap()
recs.sort(key=lambda r: gm[r.BaseGlyph])
t.BaseGlyphRecordCount = len(recs)
fb.font["COLR"] = colr
fb.font["CPAL"] = buildCPAL([[(1, 0, 0, 1), (0, 0, 1, 0.8), (0, 1, 0, 1)], [(1, 1, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0.5)]], paletteTypes=[1, 2])
here = os.path.dirname(os.path.abspath(__file__))
fb.save(os.path.join(here, "ColorCases.ttf"))

def png(w, h, fn):
    raw = b"".join(b"\x00" + b"".join(bytes(fn(x, y)) for x in range(w)) for y in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")

def square():
    pen = TTGlyphPen(None)
    pen.moveTo((0, 0)); pen.lineTo((0, 800)); pen.lineTo((800, 800)); pen.lineTo((800, 0)); pen.closePath()
    return pen.glyph()

names = [".notdef", "a", "b", "c"]
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap({0x41: "a", 0x42: "b", 0x43: "c"})
g = {n: square() for n in names}
g[".notdef"] = TTGlyphPen(None).glyph()
fb.setupGlyf(g)
fb.setupHorizontalMetrics({n: (1000, 0) for n in names})
fb.setupHorizontalHeader(ascent=1000, descent=0)
fb.setupNameTable({"familyName": "Color Strikes", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=0)
fb.setupPost()

# (ppem, bitDepth, first, last, images by glyph)
def grad(r, g, b):
    return lambda x, y: (r, g, b, (x * 37 + y * 11) % 256)
strikes = [
    (20, 32, 1, 1, {1: png(13, 17, grad(200, 0, 0))}),
    (40, 32, 1, 3, {1: png(30, 30, grad(0, 200, 0)), 2: png(25, 31, grad(0, 0, 220)), 3: png(7, 5, grad(90, 90, 0))}),
    (16, 8, 1, 3, {1: png(9, 9, grad(9, 9, 9)), 2: png(9, 9, grad(9, 9, 9)), 3: png(9, 9, grad(9, 9, 9))}),
]
cbdt = bytearray(struct.pack(">I", 0x00030000))
header = struct.pack(">II", 0x00030000, len(strikes))
sizes = b""
subtables = b""
base = 8 + 48 * len(strikes)
for ppem, depth, first, last, images in strikes:
    offsets = []
    start = len(cbdt)
    for gid in range(first, last + 1):
        offsets.append(len(cbdt) - start)
        data = images[gid]
        h = struct.unpack(">I", data[20:24])[0]
        cbdt += struct.pack(">BBbbB", h, struct.unpack(">I", data[16:20])[0], -2 if gid == 2 else 1, h - 3, ppem) + struct.pack(">I", len(data)) + data
    offsets.append(len(cbdt) - start)
    sub = struct.pack(">HHI", 1, 17, start) + b"".join(struct.pack(">I", o) for o in offsets)
    array = struct.pack(">HHI", first, last, 8) + sub
    arrayOffset = base + len(subtables)
    subtables += array
    line = struct.pack(">bbBbbbbbbbbb", ppem, 0, ppem, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    sizes += struct.pack(">IIII", arrayOffset, len(array), 1, 0) + line + line + struct.pack(">HHBBBb", first, last, ppem, ppem, depth, 1)
for tag, data in (("CBLC", header + sizes + subtables), ("CBDT", bytes(cbdt))):
    t = DefaultTable(tag); t.data = data; fb.font[tag] = t
fb.save(os.path.join(here, "ColorStrikes.ttf"))

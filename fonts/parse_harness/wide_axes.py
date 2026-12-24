"""Synthetic fonts with more than 64 variation axes.

Run with fonts/fixtures/axes as the output directory to refresh the
checked-in copies that fonts/wide_axis_tests.silk reads.

Each font has one region on a high axis for avar2, HVAR, MVAR, gvar,
GDEF and GPOS, a feature variation condition on the last axis, and a
CFF2 variant whose charstring blends on the same axis.
"""
from struct import pack


def sfnt(tables, version=65536):
    out = bytearray(pack('>IH6x', version, len(tables)))
    pos = 12 + len(tables) * 16
    body = bytearray()
    for tag, data in sorted(tables.items()):
        out += pack('>4s4xII', tag, pos + len(body), len(data))
        body += data
        body += bytes(-len(body) % 4)
    return bytes(out + body)


def region_list(axes, peaks):
    """peaks: one dict axis -> 2.14 peak per region, with 0..peak tents."""
    out = pack('>HH', axes, len(peaks))
    for region in peaks:
        for i in range(axes):
            p = region.get(i, 0)
            out += pack('>hhh', min(p, 0), p, max(p, 0))
    return out


def store(axes, peaks, rows):
    """An ItemVariationStore with one VarData of 16-bit deltas."""
    regions = region_list(axes, peaks)
    count = len(peaks)
    data = pack('>HHH', len(rows), count, count) + b''.join(pack('>H', i) for i in range(count))
    data += b''.join(b''.join(pack('>h', d) for d in row) for row in rows)
    head = 12
    return pack('>HIHI', 1, head, 1, head + len(regions)) + regions + data


def tag(i):
    return b'a%03d' % i


def fvar(axes):
    out = pack('>IHHHHHH', 65536, 16, 2, axes, 20, 0, 4 + 4 * axes)
    for i in range(axes):
        out += tag(i) + pack('>iiiHH', -65536, 0, 65536, 0, 256)
    return out


def avar(axes):
    # A bend on the last axis, then an avar2 delta from axis 66 to it.
    # With 65 axes the region has no peak, so the delta applies at the
    # default location too.
    out = pack('>HHHH', 2, 0, 0, axes)
    for i in range(axes):
        points = [(-16384, -16384), (0, 0), (16384, 16384)]
        if i == axes - 1:
            points.insert(2, (8192, 4096))
        out += pack('>H', len(points)) + b''.join(pack('>hh', a, b) for a, b in points)
    rows = [[2048 if i == axes - 1 else 0] for i in range(axes)]
    return out + pack('>II', 0, len(out) + 8) + store(axes, [{66: 16384}], rows)


def hvar(axes):
    rows = [[0, 0], [100, 0], [0, -40]]
    return pack('>HHIIII', 1, 0, 20, 0, 0, 0) + store(axes, [{axes - 1: 16384}, {64: 16384}], rows)


def mvar(axes):
    return pack('>HHHHHH', 1, 0, 0, 8, 1, 20) + b'hasc' + pack('>HH', 0, 0) + store(axes, [{axes - 1: 16384}], [[50]])


def glyph(x):
    pts = [(x, 0), (x, 700), (x + 400, 700), (x + 400, 0)]
    out = pack('>hhhhh', 1, x, 0, x + 400, 700) + pack('>HH', 3, 0)
    out += bytes([1] * 4)
    prev = 0
    for p, _ in pts:
        out += pack('>h', p - prev)
        prev = p
    prev = 0
    for _, p in pts:
        out += pack('>h', p - prev)
        prev = p
    return out


def outlines():
    glyphs = [b'', glyph(50), glyph(100)]
    loca, data = [], b''
    for g in glyphs:
        loca.append(len(data))
        data += g + bytes(len(g) % 2)
    loca.append(len(data))
    return data, b''.join(pack('>H', o // 2) for o in loca)


def gvar(axes, axis):
    peak = b''.join(pack('>h', 16384 if i == axis else 0) for i in range(axes))
    # All eight points: four outline points and four phantoms.
    deltas = bytes([7]) + bytes([50, 50, 50, 50, 0, 20, 0, 0]) + bytes([0x87])
    serialized = bytes([0]) + deltas
    record = pack('>HH', 1, 4 + 4 + len(peak)) + pack('>HH', len(serialized), 0xA000) + peak + serialized
    # Short offsets count words, so keep the record length even.
    record += bytes(len(record) % 2)
    offsets = [0, 0, len(record), len(record)]
    start = 20 + 2 * len(offsets)
    return pack('>HHHHIHHI', 1, 0, axes, 0, start, 3, 0, start) + b''.join(
        pack('>H', o // 2) for o in offsets) + record


def gdef(axes):
    return pack('>HHHHHHHI', 1, 3, 0, 0, 0, 0, 0, 18) + store(axes, [{axes - 1: 16384}], [[30]])


def gpos():
    # SinglePos format 1 on glyph 1: XAdvance 10 plus a VariationIndex device.
    coverage = pack('>HHH', 1, 1, 1)
    device = pack('>HHH', 0, 0, 0x8000)
    single = pack('>HHHhH', 1, 10, 0x44, 10, 16) + coverage + device
    lookup = pack('>HHHH', 1, 0, 1, 8) + single
    lookups = pack('>HH', 1, 4) + lookup
    features = pack('>H4sH', 1, b'kern', 8) + pack('>HHH', 0, 1, 0)
    scripts = pack('>H4sH', 1, b'DFLT', 8) + pack('>HH', 4, 0) + pack('>HHHH', 0, 0xFFFF, 1, 0)
    out = pack('>HHHHH', 1, 0, 10, 10 + len(scripts), 10 + len(scripts) + len(features))
    return out + scripts + features + lookups


def gsub(axes):
    # liga has no lookups by default. From 0.5 on the last axis a feature
    # variation substitutes glyph 2 with glyph 1.
    scripts = pack('>H4sH', 1, b'DFLT', 8) + pack('>HH', 4, 0) + pack('>HHHH', 0, 0xFFFF, 1, 0)
    features = pack('>H4sH', 1, b'liga', 8) + pack('>HH', 0, 0)
    single = pack('>HHh', 1, 6, -1) + pack('>HHH', 1, 1, 2)
    lookups = pack('>HH', 1, 4) + pack('>HHHH', 1, 0, 1, 8) + single
    condition = pack('>HHhh', 1, axes - 1, 8192, 16384)
    conditions = pack('>HI', 1, 6) + condition
    alternate = pack('>HH', 0, 1) + pack('>H', 0)
    substitutions = pack('>HHH', 1, 0, 1) + pack('>HI', 0, 12) + alternate
    records = pack('>II', 1, 0)
    variations = pack('>II', 65536, 1)
    base = 8 + 8
    variations += pack('>II', base, base + len(conditions)) + conditions + substitutions
    head = 14
    out = pack('>HHHHHI', 1, 1, head, head + len(scripts), head + len(scripts) + len(features),
               head + len(scripts) + len(features) + len(lookups))
    return out + scripts + features + lookups + variations


def cmap():
    segs = [(0x41, 0x42, -0x40), (0xFFFF, 0xFFFF, 1)]
    n = len(segs)
    body = pack('>HHHH', 2 * n, 4, 1, 0)
    body += b''.join(pack('>H', e) for _, e, _ in segs) + pack('>H', 0)
    body += b''.join(pack('>H', s) for s, _, _ in segs)
    body += b''.join(pack('>h', d) for _, _, d in segs)
    body += pack('>HH', 0, 0)
    sub = pack('>HHH', 4, 6 + len(body), 0) + body
    return pack('>HHHHI', 0, 1, 3, 1, 12) + sub


def common(axes, cff):
    head = pack('>IIIIHHQQhhhhHHhhh', 65536, 65536, 0, 0x5F0F3CF5, 0, 1000, 0, 0,
                0, 0, 500, 700, 0, 8, 2, 0, 0)
    hhea = pack('>IhhhHhhhhhhhhhhhH', 65536, 800, -200, 0, 600, 0, 0, 600, 1, 0, 0, 0, 0, 0, 0, 0, 3)
    hmtx = pack('>HhHhHh', 500, 0, 500, 50, 600, 100)
    tables = {b'head': head, b'hhea': hhea, b'hmtx': hmtx, b'cmap': cmap(), b'post': pack('>I28x', 0x30000),
              b'fvar': fvar(axes), b'avar': avar(axes), b'HVAR': hvar(axes), b'MVAR': mvar(axes),
              b'GDEF': gdef(axes), b'GPOS': gpos(), b'GSUB': gsub(axes)}
    if cff:
        tables[b'maxp'] = pack('>IH', 0x5000, 3)
        tables[b'CFF2'] = cff2(axes)
    else:
        tables[b'maxp'] = pack('>IH26x', 65536, 3)
        data, loca = outlines()
        tables[b'glyf'] = data
        tables[b'loca'] = loca
        tables[b'gvar'] = gvar(axes, 100 if axes > 100 else 64)
    return sfnt(tables, 0x4F54544F if cff else 65536)


def number(v, dict_=True):
    if -107 <= v <= 107:
        return bytes([v + 139])
    if 108 <= v <= 1131:
        v -= 108
        return bytes([247 + (v >> 8), v & 255])
    if -1131 <= v <= -108:
        v = -v - 108
        return bytes([251 + (v >> 8), v & 255])
    return (bytes([29]) + pack('>i', v)) if dict_ else (bytes([28]) + pack('>h', v))


def index2(items):
    if not items:
        return pack('>I', 0)
    offsets = [1]
    for item in items:
        offsets.append(offsets[-1] + len(item))
    return pack('>IB', len(items), 4) + b''.join(pack('>I', o) for o in offsets) + b''.join(items)


def cff2(axes):
    def cs(*ops):
        out = b''
        for op in ops:
            out += op if isinstance(op, bytes) else number(op, False)
        return out
    blend, rmoveto, rlineto = bytes([16]), bytes([21]), bytes([5])
    glyphs = [b'', cs(100, 50, 1, blend, 0, rmoveto, 0, 700, rlineto, 400, 0, rlineto, 0, -700, rlineto),
              cs(100, 0, rmoveto, 0, 700, rlineto, 400, -60, 1, blend, 0, rlineto, 0, -700, rlineto)]
    vstore = store(axes, [{axes - 1: 16384}], [[0]])
    private = number(0) + bytes([22])
    top_len = 3 * 6 + 1
    gsubrs = index2([])
    start = 5 + top_len + len(gsubrs)
    vs_at = start
    vs = pack('>H', len(vstore)) + vstore
    cs_at = vs_at + len(vs)
    chars = index2(glyphs)
    private_at = cs_at + len(chars)
    fd_at = private_at + len(private)
    fd = index2([number(len(private)) + bytes([29]) + pack('>i', private_at) + bytes([18])])
    top = (bytes([29]) + pack('>i', cs_at) + bytes([17]) + bytes([29]) + pack('>i', fd_at) + bytes([12, 36])
           + bytes([29]) + pack('>i', vs_at) + bytes([24]))
    assert len(top) == top_len, len(top)
    return pack('>BBBH', 2, 0, 5, len(top)) + top + gsubrs + vs + chars + private + fd


def fonts():
    for axes in (65, 129):
        yield f'wide-{axes}.ttf', common(axes, False)
        yield f'wide-{axes}.otf', common(axes, True)


if __name__ == '__main__':
    import sys
    from pathlib import Path
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name, data in fonts():
        (out / name).write_bytes(data)

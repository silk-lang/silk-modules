"""Synthetic fonts with more GSUB lookup steps than the port keeps inline.

lookups-20000.ttf: ccmp lists 20000 distinct lookups. Lookup j turns glyph
1 + j % 601 into the next glyph, wrapping 601 to 1, so A ends at glyph 168
only when every step runs in order.

steps-65536.ttf: ccmp lists 65535 sorted references to lookups 0 to 600, and
liga then lists 601 and 602. The original Silk keeps at most 65536 steps per table, so
only lookup 601 of liga runs: C becomes glyph 604, not 605.
"""
from struct import pack
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent/'parse_harness'))
from wide_axes import sfnt


def cmap(pairs):
    segs = [(c, c, (g - c) & 0xFFFF) for c, g in sorted(pairs)] + [(0xFFFF, 0xFFFF, 1)]
    n = len(segs)
    body = pack('>HHHH', 2 * n, 4, 1, 0)
    body += b''.join(pack('>H', e) for _, e, _ in segs) + pack('>H', 0)
    body += b''.join(pack('>H', s) for s, _, _ in segs)
    body += b''.join(pack('>H', d) for _, _, d in segs)
    body += pack('>H', 0) * n
    sub = pack('>HHH', 4, 6 + len(body), 0) + body
    return pack('>HHHHI', 0, 1, 3, 1, 12) + sub


def single(source, target):
    """SingleSubst format 1 with its one-glyph coverage."""
    return pack('>HHH', 1, 6, (target - source) & 0xFFFF) + pack('>HHH', 1, 1, source)


def lookup_list(tables, refs):
    """refs[j] picks the shared lookup table of lookup j."""
    head = 2 + 2 * len(refs)
    lookups = b''
    subs = b''
    at = []
    total = 8 * len(tables)
    for k, sub in enumerate(tables):
        at.append(head + len(lookups))
        lookups += pack('>HHHH', 1, 0, 1, total - 8 * k + len(subs))
        subs += sub
    assert head + len(lookups) < 65536
    return pack('>H', len(refs)) + b''.join(pack('>H', at[r]) for r in refs) + lookups + subs


def gsub(features, lookups):
    """features: (tag, [lookup indices]) in feature list order, all in DFLT.

    Offsets are 16-bit, so the lookups precede the features and the
    feature tables are laid out last first, leaving the longest at the end."""
    n = len(features)
    scripts = pack('>H4sH', 1, b'DFLT', 8) + pack('>HH', 4, 0) + pack('>HHH', 0, 0xFFFF, n)
    scripts += b''.join(pack('>H', i) for i in range(n))
    tables = [pack('>HH', 0, len(refs)) + b''.join(pack('>H', r) for r in refs) for _, refs in features]
    at = [0] * n
    body = b''
    for i in reversed(range(n)):
        at[i] = 2 + 6 * n + len(body)
        body += tables[i]
    assert max(at) < 65536
    flist = pack('>H', n) + b''.join(pack('>4sH', tag, at[i]) for i, (tag, _) in enumerate(features)) + body
    head = 10
    assert head + len(scripts) + len(lookups) < 65536
    return pack('>HHHHH', 1, 0, head, head + len(scripts) + len(lookups), head + len(scripts)) + \
        scripts + lookups + flist


def font(glyphs, chars, layout):
    head = pack('>IIIIHHQQhhhhHHhhh', 65536, 65536, 0, 0x5F0F3CF5, 0, 1000, 0, 0,
                0, 0, 1000, 700, 0, 8, 2, 0, 0)
    hhea = pack('>IhhhHhhhhhhhhhhhH', 65536, 800, -200, 0, 1000, 0, 0, 1000, 1, 0, 0, 0, 0, 0, 0, 0, glyphs)
    hmtx = b''.join(pack('>Hh', 100 + g % 800, 0) for g in range(glyphs))
    tables = {b'head': head, b'hhea': hhea, b'hmtx': hmtx, b'cmap': cmap(chars),
              b'post': pack('>I28x', 0x30000), b'maxp': pack('>IH26x', 65536, glyphs),
              b'glyf': b'', b'loca': bytes(2 * (glyphs + 1)), b'GSUB': layout}
    return sfnt(tables)


def fonts():
    cycle = [single(1 + k, 2 + k) for k in range(600)] + [single(601, 1)]
    yield 'lookups-20000.ttf', font(602, [(0x41, 1), (0x42, 2)],
                                    gsub([(b'ccmp', list(range(20000)))],
                                         lookup_list(cycle, [j % 601 for j in range(20000)])))
    chain = [single(1 + k, 2 + k) for k in range(601)] + [single(603, 604), single(604, 605)]
    sorted_refs = [j * 601 // 65535 for j in range(65535)]
    yield 'steps-65536.ttf', font(606, [(0x41, 1), (0x43, 603)],
                                  gsub([(b'ccmp', sorted_refs), (b'liga', [601, 602])],
                                       lookup_list(chain, list(range(603)))))


if __name__ == '__main__':
    out = Path(sys.argv[1])
    for name, data in fonts():
        (out/name).write_bytes(data)

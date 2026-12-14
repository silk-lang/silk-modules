"""Small Fontations extended fixtures from test_font_builder.silk, built on demand."""
from struct import pack, unpack_from


def sfnt(tables):
    out = bytearray(pack('>IH6x', 65536, len(tables)))
    pos = 12 + len(tables) * 16
    body = bytearray()
    for tag, data in tables.items():
        out += pack('>4s4xII', tag, pos + len(body), len(data))
        body += data
        body += bytes(-len(body) % 4)
    return out + body


def table(font, tag):
    for i in range(unpack_from('>H', font, 4)[0]):
        name, start, size = unpack_from('>4s4xII', font, 12 + 16 * i)
        if name == tag:
            return font[start:start + size]
    raise ValueError(tag)


def head(long=False):
    return pack('>I14xH30xH2x', 65536, 1000, long)


def header(n, vertical=False, extended=True):
    return (pack('>I8h14x', 69632 if vertical else 65536, 800, -200, 50, 2000, -100, -100, 2000, 1)
            + pack('>I' if extended else '>H', n))


def records(advance, n, tail):
    return (b''.join(pack('>Hh', advance + i % 100, -(i % 300)) for i in range(n))
            + b''.join(pack('>h', -10 - i) for i in range(tail)))


def offsets(long, first, last, count=65537):
    def item(n):
        return pack('>I', n) if long else pack('>H', n // 2)
    return item(0) * 2 + item(first) * (count - 2) + item(last)


def gvar(long, wide=False, count=65537, extended=True):
    # Two tuples shift the composite (gid 1) and its child (last gid).
    width = 3 if extended else 2

    def record(data, pad=False):
        start = 65537 if pad else 6 + width
        b = (pack('>H', 1) + start.to_bytes(width, 'big')
             + pack('>HH', len(data), 8192) + bytes(start - 6 - width) + data)
        return b + bytes(0 if long else len(b) % 2)

    first = record(bytes.fromhex('00 04 14003c0000 04 0000000000'))
    second = record(bytes.fromhex('00 07 2828282800640000 07 00000000000028ec'), wide)
    locs = offsets(long, len(first), len(first) + len(second), count)
    shared = 18 + width + len(locs)
    return (pack('>IHHI', 65536, 1, 1, shared) + count.to_bytes(width, 'big')
            + pack('>HI', long, shared + 2) + locs + pack('>H', 16384) + first + second)


def variation_fixtures():
    extended = gvar(True)
    legacy = gvar(False, count=3, extended=False)
    for i, tables in enumerate(({b'GVAR': extended}, {b'GVAR': extended, b'gvar': legacy},
                                {b'gvar': legacy}, {b'GVAR': extended[:20], b'gvar': legacy},
                                {b'GVAR': extended[:21], b'gvar': legacy})):
        yield f'gvarSelect{i}', sfnt(tables)
    for i in range(4):
        long = bool(i & 1)
        ext = bool(i & 2)
        yield f'gvarExtended{i}', gvar(long, ext)
        data = bytearray(gvar(long, count=3, extended=ext))
        for start, end in [(8, 4), (65530, 65528), (65530, 65530)]:
            indexes = pack('>II' if long else '>HH', start, end)
            data[20+ext:20+ext+len(indexes)] = indexes
            yield f'gvarReversed{i}-{start}-{end}', bytes(data)


def outline_tables(long, legacy):
    outline = bytes.fromhex('ffff0000000000500050 2002010000000000 '
                            '000100000000005000500003000080808080000000500000ffb00000000000500000')
    tables = {b'head': head(long), b'MAXP': pack('>I3s26x', 65536, b'\x01\0\x01'),
              b'GLYF': outline, b'LOCA': offsets(long, 18, 52), b'HHEA': header(1),
              b'HMTX': pack('>H131074x', 1000)}
    if legacy:
        tables.update({b'maxp': pack('>IH26x', 65536, 3),
                       b'glyf': bytes.fromhex('000100000000000a000a000200000101010000000a000000000000000a00'),
                       b'loca': pack('>IIII', 0, 0, 30, 30) if long else pack('>HHHH', 0, 0, 15, 15)})
    return tables


def fixtures():
    wide = {b'head': head(), b'MAXP': bytes.fromhex('00005000011172'), b'HHEA': header(70000),
            b'HMTX': records(1000, 70000, 2), b'VHEA': header(70000, True),
            b'VMTX': records(1200, 70000, 2)}
    legacy = {b'maxp': bytes.fromhex('000050000003'), b'hhea': header(2, False, False),
              b'hmtx': records(500, 2, 1), b'vhea': header(2, True, False), b'vmtx': records(600, 2, 1)}
    for n in range(6):
        tables = wide | (legacy if n & 1 else {})
        if n >= 2:
            tables[b'glyf' if n < 4 else b'GLYF'] = b''
        yield f'wideMetrics{n}', sfnt(tables)
    for n, outline in enumerate((None, b'glyf', b'GLYF')):
        tables = {b'head': head(), **legacy}
        if outline:
            tables[outline] = b''
        yield f'legacyMetrics{n}', sfnt(tables)
    for n in (0, 3, 0xffffffff):
        data = records(500, 2, 1)
        yield f'badMetrics{n}', sfnt({b'HHEA': header(n), b'HMTX': data,
                                       b'VHEA': header(n, True), b'VMTX': data})
    for n in range(8):
        tables = outline_tables(bool(n & 4), bool(n & 1))
        if not n & 2:
            tables.pop(b'HHEA')
            tables[b'hhea'] = header(1, False, False)
            tables[b'hmtx'] = tables.pop(b'HMTX')
        yield f'wideOutline{n}', sfnt(tables)
    tables = outline_tables(True, True)
    tables.pop(b'LOCA')
    yield 'missingLoca', sfnt(tables)
    tables[b'LOCA'] = b'\0'
    yield 'badLoca', sfnt(tables)
    for n in range(4):
        tables = outline_tables(True, bool(n & 1))
        tables.update({b'GVAR': gvar(bool(n & 2)), b'VHEA': header(1, True),
                       b'VMTX': pack('>H131074x', 1200)})
        yield f'wideGvar{n}', sfnt(tables)

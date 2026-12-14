"""Small input fonts exercising the state machine boundary flags."""
from struct import pack, unpack_from


def add_table(base, tag, body):
    # Rebuild the table directory with absolute offsets. The dump tests
    # never write or distribute modified copies of the bundled fonts.
    tables = {tag: body}
    for i in range(unpack_from('>H', base, 4)[0]):
        name, _, at, size = unpack_from('>4sIII', base, 12 + i * 16)
        if name not in (b'GSUB', b'GPOS', b'kern', tag):
            tables[name] = base[at:at+size]
    count = len(tables)
    entry = count.bit_length() - 1
    span = 16 << entry
    header = pack('>IHHHH', 65536, count, span, entry, 16 * count - span)
    directory = bytearray()
    data = bytearray()
    for name, raw in sorted(tables.items()):
        offset = 12 + 16 * count + len(data)
        padded = raw + bytes(-len(raw) % 4)
        checksum = sum(unpack_from(f'>{len(padded)//4}I', padded)) & 0xffffffff
        directory.extend(pack('>4sIII', name, checksum, offset, len(raw)))
        data.extend(padded)
    return header + directory + data


def morx(kind, bits, reverse=False):
    # Glyph A (34) is class 4. Entries select the action only for A.
    action = pack('>HH', 0, bits)
    idle = bytes(4)
    if kind == 1:
        action += pack('>HH', 0, 65535)
        idle += pack('>HH', 65535, 65535)
    if kind == 2:
        action += bytes(2)
        idle += bytes(2)
    if kind == 5:
        action += pack('>HH', 65535, 0)
        idle += pack('>HH', 65535, 65535)
    table = pack('>4I', 5, 28, 36, 46) + bytes(12)
    table += pack('>4H', 8, 34, 1, 4) + pack('>5H', 0, 0, 0, 0, 1) + idle + action
    sub = pack('>III', len(table)+12, kind | (0x40000000 if reverse else 0), 1) + table
    return pack('>6I', 0x20000, 1, 1, len(sub)+16, 0, 1) + sub


def kerx():
    # An attachment lookup with an action but no preceding mark.
    state = pack('>5I', 5, 20, 28, 38, 0)
    state += pack('>4H', 8, 34, 1, 4) + pack('>5H', 0, 0, 0, 0, 1)
    state += pack('>6H', 0, 0, 65535, 0, 0, 0)
    return pack('>5I', 0x20000, 1, 12+len(state), 4, 0) + state


def state_fonts(base, dest):
    for name, body in [('rearrange', morx(0, 1)), ('mark', morx(0, 0x8001)),
                       ('reverse', morx(0, 0, True)), ('context', morx(1, 0)),
                       ('ligature', morx(2, 0x2000)), ('insert', morx(5, 0)),
                       ('attach', kerx())]:
        path = dest / f'{name}.ttf'
        path.write_bytes(add_table(base, b'kerx' if name == 'attach' else b'morx', body))
        yield path

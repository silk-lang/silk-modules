"""Small input fonts exercising the state machine boundary flags."""
import re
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


def pair_fonts(base, dest):
    """Two kern lookups add advances. A net zero still forbids a break."""
    def array(*items):
        return pack(f'>{len(items)}H', *(x & 65535 for x in items))

    def matrix(delta):
        # Format 2 for A,B with two classes per side and a single value.
        body = array(2, 24, 4, 0, 30, 38, 2, 2, 0, 0, 0, delta)
        body += array(1, 1, 34, 1, 34, 1, 1, 1, 35, 1, 1)
        return array(2, 0, 1, 8) + body

    script = array(1) + b'latn' + array(8, 4, 0, 0, 65535, 1, 0)
    feature = array(1) + b'kern' + array(8, 0, 3, 0, 1, 2)
    # Disjoint chaining context before the two pair lookups.
    chain = array(8, 0, 1, 8, 3, 0, 1, 12, 0, 0, 1, 1, 65534)
    for name, a, b in [('add', -20, 7), ('cancel', -20, 20), ('overflow', 32000, 900)]:
        first = matrix(a)
        end = 8 + len(chain)
        lookups = array(3, 8, end, end+len(first)) + chain + first + matrix(b)
        gpos = array(1, 0, 10, 10+len(script), 10+len(script)+len(feature))
        path = dest / f'kern-{name}.ttf'
        path.write_bytes(add_table(base, b'GPOS', gpos + script + feature + lookups))
        yield path


def aat_corpora(root, dest):
    """Extract the same Rust shape() inputs as upstream bench/aat-corpora.py."""
    call = re.compile(r'shape\(\s*"([^"]+)",\s*((?:"(?:[^"\\]|\\.)*"\s*(?:\\\s*)?)+),', re.S)
    groups = {}
    for source in sorted((root/'tests/shaping').glob('*.rs')):
        for name, literal in call.findall(source.read_text(encoding='utf-8')):
            literal = re.sub(r'\\\n\s*', '', literal.strip()[1:-1])
            text = re.sub(r'\\u\{([0-9a-fA-F]+)\}', lambda m: chr(int(m[1], 16)), literal)
            if text and '\\' not in text and '\n' not in text:
                groups.setdefault(name, {})[text] = None
    for i, (name, texts) in enumerate(sorted(groups.items())):
        path = (root/name).resolve()
        if root not in path.parents or not path.is_file():
            continue
        with path.open('rb') as handle:
            header = handle.read(4096)
        if len(header) < 12 or header[:4] == b'ttcf':
            continue
        count = unpack_from('>H', header, 4)[0]
        if not any(header[at:at+4] in (b'morx', b'mort', b'kerx')
                   for at in range(12, min(len(header), 12+16*count), 16)):
            continue
        corpus = dest/f'aat-{i}.txt'
        corpus.write_bytes(('\n'.join(texts)+'\n').encode('utf-8', 'surrogatepass'))
        yield path, corpus

"""Intl.ListFormat patterns: the CLDR 48 list patterns of the original SilkJS
engine (intl_list_data.silk), as table `list`.

Key: a CLDR locale, lower case with '-'. Value: nine pattern set indices
(conjunction, disjunction, unit; each long, short, narrow). Key `#sets`: the
pattern sets, each [start, middle, end, pair] with [between, after] texts.
"""
import re

HEADER = '''silk-lang/modules silkjs/modules/engine/src/intl_list_data.silk (CLDR 48.0.0 listPatterns).
CLDR data: Unicode License V3, https://www.unicode.org/license.txt'''


def _blob(source, name):
    m = re.search(r'pub fn ' + name + r'\(\) -> &\'static \[u8\] \{\s*return b"((?:[^"\\]|\\.)*)"', source)
    text = m.group(1)
    out = bytearray()
    i = 0
    while i < len(text):
        if text[i] == '\\':
            c = text[i + 1]
            if c == 'x':
                out.append(int(text[i + 2:i + 4], 16))
                i += 4
                continue
            out.append({'n': 10, 't': 9, '0': 0, '\\': 92, '"': 34}[c])
            i += 2
            continue
        out += text[i].encode()
        i += 1
    return bytes(out)


def tables(args, out, headers):
    path = args.original / 'silkjs' / 'modules' / 'engine' / 'src' / 'intl_list_data.silk'
    source = path.read_text()
    names = _blob(source, 'locales').split(b'\0')
    table = _blob(source, 'table')
    sets = _blob(source, 'sets')
    pool = _blob(source, 'strings')
    r16 = lambda b, at: b[at] + b[at + 1] * 256

    def text(offset):
        end = pool.index(b'\0', offset)
        return pool[offset:end].decode()

    entries = {}
    for index, name in enumerate(names):
        key = name.decode().lower().replace('_', '-')
        entries.setdefault(key, [r16(table, index * 18 + k * 2) for k in range(9)])
    count = len(sets) // 16
    entries['#sets'] = [[[text(r16(sets, s * 16 + p * 4)), text(r16(sets, s * 16 + p * 4 + 2))] for p in range(4)]
                        for s in range(count)]
    out['list'] = entries
    headers['list'] = HEADER

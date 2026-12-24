"""Unit list patterns for Intl.DurationFormat, from the original SilkJS engine.

  durationList  lowercase CLDR locale -> [long, short, narrow] unit list
                patterns, each [start, middle, end, pair] with every pattern
                [between, after] (CLDR '{0}<between>{1}<after>').
"""
from pathlib import Path

from number import byte_function, names, u16

HEADER = '''SilkJS modules f87d615 intl_list_data.silk (unit list patterns).
CLDR 48.0.0 data: Unicode License V3, https://www.unicode.org/license.txt'''


def tables(args, out, headers):
    src = Path(args.original) / 'silkjs' / 'modules' / 'engine' / 'src'
    text = (src / 'intl_list_data.silk').read_text()
    locales = names(byte_function(text, 'locales'))
    table = byte_function(text, 'table')
    sets = byte_function(text, 'sets')
    pool = byte_function(text, 'strings')

    def string(offset):
        return pool[offset:pool.index(0, offset)].decode()

    def pattern_set(index):
        return [[string(u16(sets, index * 16 + part * 4)), string(u16(sets, index * 16 + part * 4 + 2))]
                for part in range(4)]

    result = {}
    for index, name in enumerate(locales):
        result[name.lower()] = [pattern_set(u16(table, index * 18 + (6 + style) * 2)) for style in range(3)]
    out['durationList'] = result
    headers['durationList'] = HEADER

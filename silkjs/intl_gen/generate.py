#!/usr/bin/env python3
"""Regenerates the Intl data tables (intl_table_*.silk, intl_tables.silk).

  python3 silkjs/intl_gen/generate.py --quickjs QUICKJS --original MODULES

QUICKJS is a checkout of bellard/quickjs at 7d1c13c5 and MODULES one of
silk-lang/modules at f87d615 (the original SilkJS engine). The tables hold
exactly the CLDR data those engines embed.
"""
import argparse
import json
from pathlib import Path

import importlib

import tables
import locale_data

# Area modules in this folder, each with tables(args, out, headers).
AREAS = [
    'locale_zones',
    'number',
    'datetime',
    'list_patterns',
    'duration_list',
]

QUICKJS_HEADER = '''QuickJS 7d1c13c5d8f8c6b32893786ed35cdcebd88194d2 intl/locale-data.c, see LICENSE.quickjs.
CLDR data: Unicode License V3, https://www.unicode.org/license.txt'''


def quickjs_tables(quickjs: Path, out: dict):
    data = locale_data.load(quickjs / 'intl' / 'locale-data.c')
    out['locale'] = {r['locale']: {k: v for k, v in r.items() if k != 'locale'} for r in data['locales']}
    out['likely'] = {k: json.dumps(v) for k, v in data['likely'].items()}
    out['display'] = data['display']
    out['meta'] = {
        'localeOrder': [r['locale'] for r in data['locales']],
        'calendarPreferences': data['calendarPreferences'],
        'timeData': data['timeData'],
        'weekData': data['weekData'],
        'scriptDirection': data['scriptDirection'],
        'currencies': data['currencies'],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--quickjs', type=Path, required=True)
    parser.add_argument('--original', type=Path, required=True)
    args = parser.parse_args()
    out = {}
    quickjs_tables(args.quickjs, out)
    headers = {name: QUICKJS_HEADER for name in out}
    # Each area module adds its tables: AREA.tables(args, out, headers).
    for area in AREAS:
        importlib.import_module(area).tables(args, out, headers)
    for name, entries in out.items():
        tables.write_table(name, entries, headers[name])
    tables.write_dispatch(out.keys())


if __name__ == '__main__':
    main()

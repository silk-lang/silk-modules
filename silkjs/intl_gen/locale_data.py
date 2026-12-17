"""Reads QuickJS intl/locale-data.c (pinned 7d1c13c5) into Python values.

The C file is generated from CLDR by QuickJS's gen-locale-data.js. SilkJS
embeds the same tables (intl_locale_data.silk names its SHA-256), so the
prelude reads exactly what the original engine reads.
"""
import re

TOKEN = re.compile(r'''
    (?P<comment>/\*.*?\*/|//[^\n]*)
  | (?P<string>"(?:[^"\\]|\\.)*")
  | (?P<number>0[xX][0-9a-fA-F]+|-?\d+)
  | (?P<ident>[A-Za-z_][A-Za-z_0-9]*)
  | (?P<punct>[{}\[\](),;=*:])
  | (?P<space>\s+)
''', re.S | re.X)


def unescape(body: str) -> str:
    out = bytearray()
    i = 0
    raw = body.encode('utf-8')
    while i < len(raw):
        c = raw[i]
        if c != 0x5c:
            out.append(c)
            i += 1
            continue
        n = chr(raw[i + 1])
        if n in '01234567':
            j = i + 1
            digits = ''
            while j < len(raw) and len(digits) < 3 and chr(raw[j]) in '01234567':
                digits += chr(raw[j])
                j += 1
            out.append(int(digits, 8))
            i = j
        elif n == 'x':
            j = i + 2
            digits = ''
            while j < len(raw) and chr(raw[j]) in '0123456789abcdefABCDEF':
                digits += chr(raw[j])
                j += 1
            out.append(int(digits, 16))
            i = j
        else:
            out.append({'n': 10, 't': 9, 'r': 13, '"': 34, '\\': 92, "'": 39}[n])
            i += 2
    return out.decode('utf-8')


def tokens(text):
    for m in TOKEN.finditer(text):
        kind = m.lastgroup
        if kind in ('comment', 'space'):
            continue
        yield kind, m.group(kind)


def parse_value(toks, pos):
    kind, value = toks[pos]
    if value == '{':
        items = []
        pos += 1
        while toks[pos][1] != '}':
            item, pos = parse_value(toks, pos)
            items.append(item)
            if toks[pos][1] == ',':
                pos += 1
        return items, pos + 1
    if kind == 'string':
        parts = []
        while pos < len(toks) and toks[pos][0] == 'string':
            parts.append(unescape(toks[pos][1][1:-1]))
            pos += 1
        return ''.join(parts), pos
    if kind == 'number':
        return int(value, 0), pos + 1
    if kind == 'ident':
        return ('ref', value), pos + 1
    raise ValueError('unexpected %r' % (value,))


def definitions(path):
    """name -> parsed initializer for every top-level `... name[] = {...};`."""
    text = open(path, encoding='utf-8').read()
    toks = list(tokens(text))
    result = {}
    i = 0
    while i < len(toks):
        if toks[i][1] == '=' and toks[i - 1][1] == ']' and toks[i - 2][1] == '[':
            name = toks[i - 3][1]
            value, i = parse_value(toks, i + 1)
            result[name] = value
        else:
            i += 1
    return result


def pool(text):
    return text.split('\0')


def load(path):
    d = definitions(path)
    tab = lambda name: d[name]
    locales = []
    for row in d['locale_data_table']:
        (name, compact, symbols, patterns, *rest) = row
        (ml, ms, mn, wl, ws, wn, era, ampm, dp, dpn, dps, dpm, dpl, dpf,
         tps, tpm, tpl, tpf, cps, cpm, cpl, cpf, ncompact, g1, g2, coff, ncur) = rest
        compact_rows = [] if compact == ('ref', 'NULL') or compact == 0 else d[compact[1]]
        symbol_names = ['decimal', 'group', 'plusSign', 'minusSign', 'percentSign', 'infinity', 'nan']
        symbol_tabs = ['decimal_tab', 'group_tab', 'plusSign_tab', 'minusSign_tab', 'percentSign_tab', 'infinity_tab', 'nan_tab']
        record = {
            'locale': name,
            'symbols': {k: tab(t)[i] for k, t, i in zip(symbol_names, symbol_tabs, symbols)},
            'patterns': dict(zip(['decPos', 'decNeg', 'curPos', 'curNeg', 'accPos', 'accNeg', 'pctPos', 'pctNeg'],
                                 [tab('pattern_tab')[i] for i in patterns])),
            'compact': [[r[0], r[1] if isinstance(r[1], str) else None, r[2] if isinstance(r[2], str) else None]
                        for r in compact_rows[:ncompact]],
            'monthLong': pool(tab('month_long_tab')[ml]),
            'monthShort': pool(tab('month_short_tab')[ms]),
            'monthNarrow': pool(tab('month_narrow_tab')[mn]),
            'weekdayLong': pool(tab('weekday_long_tab')[wl]),
            'weekdayShort': pool(tab('weekday_short_tab')[ws]),
            'weekdayNarrow': pool(tab('weekday_narrow_tab')[wn]),
            'era': pool(tab('era_tab')[era]),
            'ampm': pool(tab('ampm_tab')[ampm]),
            'dayPeriod': pool(tab('dayperiod_tab')[dp]),
            'dayPeriodNarrow': pool(tab('dayperiod_narrow_tab')[dpn]),
            'datePattern': [tab('date_pattern_tab')[i] for i in (dps, dpm, dpl, dpf)],
            'timePattern': [tab('time_pattern_tab')[i] for i in (tps, tpm, tpl, tpf)],
            'combinedPattern': [tab('combined_pattern_tab')[i] for i in (cps, cpm, cpl, cpf)],
            'groupSize': [g1, g2],
        }
        data = tab('locale_currency_data')
        p = coff
        currencies = []
        for _ in range(ncur):
            vals = []
            for _ in range(2):
                val = shift = 0
                while True:
                    b = data[p]
                    p += 1
                    val |= (b & 0x7f) << shift
                    shift += 7
                    if not b & 0x80:
                        break
                vals.append(val)
            currencies.append([tab('currency_code_tab')[vals[0]], tab('currency_sym_tab')[vals[1]]])
        record['currencies'] = currencies
        locales.append(record)
    likely = {}
    for entry in d['likely_subtags_tab']:
        key, value = entry.split('\0')
        likely[key] = value
    display = {}
    for row in d['display_names_data']:
        name = row[0]
        fields = ['languages', 'regions', 'regionsShort', 'scripts', 'calendars', 'dateTimeFields', 'currencies']
        for field, ref in zip(fields, row[1:]):
            items = pool(d[ref[1]])
            pairs = {}
            for k in range(0, len(items) - 1, 2):
                if items[k] == '':
                    break
                pairs.setdefault(items[k], items[k + 1])
            display[name + '/' + field] = pairs
    return {
        'locales': locales,
        'likely': likely,
        'calendarPreferences': {k: v for k, v in d['cal_pref_tab']},
        'timeData': {k: v for k, v in d['time_data_tab']},
        'weekData': {r[0]: r[1:] for r in d['week_data_tab']},
        'scriptDirection': {k: v for k, v in d['script_dir_tab']},
        'currencies': d['intl_supported_currencies'],
        'display': display,
    }


if __name__ == '__main__':
    import sys, json
    data = load(sys.argv[1])
    print(len(data['locales']), 'locales', len(data['likely']), 'likely subtags')
    print(json.dumps(data['locales'][0], ensure_ascii=False)[:2000])
    en = [l for l in data['locales'] if l['locale'] == 'en'][0]
    print(json.dumps(en, ensure_ascii=False)[:3000])

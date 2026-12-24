"""Intl.DateTimeFormat tables: CLDR patterns, names and calendars.

The original engine compiles CLDR 48 into binary the original Silk tables (intl_date_skeleton_data,
intl_datetime_glue_data, intl_day_period_data, intl_zone_name_data,
intl_default_numbering_data) and keeps the calendar tables of the Chinese, Dangi,
Umm al-Qura and Persian calendars in the standard library (silk.time.calendar_data).
This module decodes those tables from a silk-lang/modules checkout (and the
silk-lang/silk standard library next to it) into the JSON tables the prelude reads:

  dtskel    L:<locale> per-calendar profile ids, P:<id> style patterns, S:<id>
            availableFormats skeletons, N:<id> calendar month and era names.
  dtglue    <locale> the four date-time glue patterns (full to short).
  dtperiod  R:<language> flexible day period rules, N:<locale> their names.
  dtzone    zone name data: Z:<zone> cid, C:<cid> zone, G:<metazone> golden zones,
            L:<locale> names (only what differs from the parent locale).
  dtmisc    calendar tables and default numbering systems.
"""
import json
import re
import zlib
from pathlib import Path

HEADER = '''SilkJS engine (silk-lang/modules) intl_date_skeleton_data, intl_datetime_glue_data,
intl_day_period_data, intl_zone_name_data, intl_default_numbering_data and silk.time.calendar_data.
CLDR data: Unicode License V3, https://www.unicode.org/license.txt'''

NONE16 = 0xFFFF
NONE24 = 0xFFFFFF


def literals(path: Path):
    """Every `fn NAME() -> &'static [u8]` of a generated the original Silk file as bytes."""
    text = path.read_text()
    out = {}
    for match in re.finditer(r"pub fn (\w+)\(\) -> &'static \[u8\] \{\s*return b\"((?:[^\"\\]|\\.)*)\"", text):
        out[match.group(1)] = decode(match.group(2))
    return out


def decode(body: str) -> bytes:
    out = bytearray()
    i = 0
    while i < len(body):
        c = body[i]
        if c == '\\':
            k = body[i + 1]
            if k == 'x':
                out.append(int(body[i + 2:i + 4], 16))
                i += 4
                continue
            out += {'n': b'\n', 't': b'\t', '0': b'\0', '\\': b'\\', '"': b'"'}[k]
            i += 2
            continue
        out += c.encode()
        i += 1
    return bytes(out)


def consts(path: Path):
    text = path.read_text()
    out = {}
    for match in re.finditer(r'pub const (\w+): \[i32; \d+\] = \[([^\]]*)\]', text):
        out[match.group(1)] = [int(v) for v in re.findall(r'-?\d+', match.group(2))]
    return out


def r16(b, at):
    return b[at] | b[at + 1] << 8


def r24(b, at):
    return b[at] | b[at + 1] << 8 | b[at + 2] << 16


def r32s(b, at):
    v = b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24
    return v - (1 << 32) if v >= 1 << 31 else v


def cstr(b, at):
    end = b.index(0, at)
    return b[at:end].decode()


def nul_list(b):
    return b.decode().split('\0')


def skeletons(src: Path, out: dict):
    d = literals(src / 'intl_date_skeleton_data.silk')
    pool, offsets = d['strings'], d['stringOffsets']

    def text(i):
        return None if i == NONE16 else cstr(pool, r24(offsets, i * 3))
    locales = nul_list(d['locales'])
    table, profiles, styles, sets, names = d['table'], d['profiles'], d['styles'], d['sets'], d['names']
    calendars = 12
    entries = {}
    lunar_names = set()
    for index, locale in enumerate(locales):
        row = index * calendars * 2
        ids = []
        for slot in range(calendars):
            p = r16(table, row + slot * 2)
            ids.append(-1 if p == NONE16 else p)
            if p != NONE16 and slot in (2, 4):
                lunar_names.add(r24(profiles, p * 9 + 6))
        entries['L:' + locale.lower()] = ids
    count = len(profiles) // 9
    for p in range(count):
        s, st, nm = r24(profiles, p * 9), r24(profiles, p * 9 + 3), r24(profiles, p * 9 + 6)
        patterns = [text(r16(styles, s + k * 2)) for k in range(8)]
        numbers = [text(r16(styles, s + 16 + k * 2)) for k in range(4)]
        entries['P:%d' % p] = {'s': patterns, 'n': numbers, 'set': st, 'names': None if nm == NONE24 else nm}
        key = 'S:%d' % st
        if key not in entries:
            n = r16(sets, st)
            entries[key] = [[text(r16(sets, st + 2 + e * 4)), text(r16(sets, st + 4 + e * 4))] for e in range(n)]
        if nm != NONE24 and ('N:%d' % nm) not in entries:
            months = names[nm]
            widths = [[text(r16(names, nm + 1 + (w * months + i) * 2)) or '' for i in range(months)] for w in range(3)]
            base = nm + 1 + months * 6
            eras = []
            for e in range(names[base]):
                at = base + 1 + e * 7
                eras.append([names[at]] + [text(r16(names, at + 1 + w * 2)) or '' for w in range(3)])
            record = {'m': widths, 'e': eras, 'leap': None, 'cyc': None}
            if nm in lunar_names:
                lb = base + 1 + names[base] * 7
                record['leap'] = [text(r16(names, lb + w * 2)) or '' for w in range(3)]
                record['cyc'] = [text(r16(names, lb + 6 + i * 2)) or '' for i in range(60)]
            entries['N:%d' % nm] = record
    out['dtskel'] = entries


def glue(src: Path, out: dict):
    d = literals(src / 'intl_datetime_glue_data.silk')
    entries = {}
    for index, locale in enumerate(nul_list(d['locales'])):
        entries[locale.lower()] = [cstr(d['strings'], r16(d['table'], index * 8 + s * 2)) for s in range(4)]
    out['dtglue'] = entries


def periods(src: Path, out: dict):
    d = literals(src / 'intl_day_period_data.silk')
    count = int(re.search(r'PERIOD_COUNT: usize = (\d+)', (src / 'intl_day_period_data.silk').read_text()).group(1))
    entries = {}
    rules = d['rules']
    for index, language in enumerate(nul_list(d['languages'])):
        at = r16(d['ruleOffsets'], index * 2)
        n = rules[at]
        entries['R:' + language.lower()] = [list(rules[at + 1 + k * 4:at + 5 + k * 4]) for k in range(n)]
    names = d['names']
    for index, locale in enumerate(nul_list(d['locales'])):
        base = r16(d['table'], index * 2)
        widths = []
        for w in range(3):
            row = []
            for p in range(count):
                o = r16(names, base + (w * count + p) * 2)
                row.append(None if o == NONE16 else cstr(d['strings'], o))
            widths.append(row)
        entries['N:' + locale.lower()] = widths
    out['dtperiod'] = entries


def mask_names(raw, at, mask):
    """[mask, texts of the set bits in bit order] and the offset after them."""
    texts = [mask]
    for bit in range(7):
        if mask >> bit & 1:
            end = raw.index(0, at)
            texts.append(raw[at:end].decode())
            at = end + 1
    return texts, at


def zones(src: Path, out: dict):
    path = src / 'intl_zone_name_data.silk'
    d = literals(path)
    text = path.read_text()
    greenwich = int(re.search(r'GREENWICH: usize = (\d+)', text).group(1))
    entries = {}
    cids = nul_list(d['zoneNames'])
    if cids[-1] == '':
        cids.pop()
    # Names of temporal_timezone_data, in its name order, map to cids.
    tz = (src / 'temporal_timezone_data.silk').read_text()
    m = re.search(r"pub fn tzName\(index: i32\)[^{]*\{\s*let offsets = b\"([^\"]*)\"\s*let data = b\"([^\"]*)\"", tz)
    offsets, blob = decode(m.group(1)), decode(m.group(2))
    count = int(re.search(r'ti_tz_name_count: i32 = (\d+)', tz).group(1))
    for i in range(count):
        name = blob[r16(offsets, i * 2):r16(offsets, i * 2 + 2)].decode()
        cid = r16(d['nameZones'], i * 2)
        if cid != NONE16:
            entries['Z:' + name.lower()] = cid
    countries = d['countries'].decode()
    entries['countries'] = [countries[i:i + 2] for i in range(0, len(countries), 2)]
    entries['greenwich'] = greenwich
    zt, uses = d['zones'], d['usages']
    for cid, name in enumerate(cids):
        country, flags, usage = zt[cid * 4], zt[cid * 4 + 1], r16(zt, cid * 4 + 2)
        used = None
        if usage != NONE16:
            used = [[uses[usage + 1 + n * 9], r32s(uses, usage + 2 + n * 9), r32s(uses, usage + 6 + n * 9)] for n in range(uses[usage])]
        entries['C:%d' % cid] = [name, -1 if country == 255 else country, flags & 1, used]
    goldens, gt = d['goldens'], d['goldenTable']
    for mz in range(len(gt) // 2):
        at = r16(gt, mz * 2)
        n = goldens[at]
        entries['G:%d' % mz] = [[goldens[at + 1 + k * 5:at + 4 + k * 5].rstrip(b'\0').decode(), r16(goldens, at + 4 + k * 5)] for k in range(n)]
    locales = nul_list(d['locales'])
    records, table, formats = d['records'], d['table'], d['formats']
    for index, locale in enumerate(locales):
        offset, fmt = r24(table, index * 5), r16(table, index * 5 + 3)
        raw_len, packed_len = r24(records, offset), r16(records, offset + 3)
        raw = zlib.decompress(records[offset + 5:offset + 5 + packed_len], -15)
        assert len(raw) == raw_len
        parent = r16(raw, 0)
        at = 2
        metazones = {}
        n = raw[at]
        at += 1
        for _ in range(n):
            mz, mask = raw[at], raw[at + 1]
            texts, at = mask_names(raw, at + 2, mask)
            metazones[str(mz)] = texts
        n = r16(raw, at)
        at += 2
        zone_names = {}
        for _ in range(n):
            cid, mask = r16(raw, at), raw[at + 2]
            texts, at = mask_names(raw, at + 3, mask)
            zone_names[str(cid)] = texts
        n = raw[at]
        at += 1
        country_names = {}
        for _ in range(n):
            ci = raw[at]
            end = raw.index(0, at + 1)
            country_names[str(ci)] = raw[at + 1:end].decode() or 0
            at = end + 1
        fmts = []
        f = fmt
        for _ in range(4):
            end = formats.index(0, f)
            fmts.append(formats[f:end].decode())
            f = end + 1
        entries['L:' + locale.lower()] = {'p': None if parent == NONE16 else locales[parent].lower(), 'f': fmts,
                                          'm': metazones, 'z': zone_names, 't': country_names}
    out['dtzone'] = entries


def misc(src: Path, silk: Path, out: dict):
    entries = {}
    data = consts(silk / 'stdlib' / 'silk' / 'time' / 'calendar_data.silk')
    for name in ('CHINESE_YEARS', 'DANGI_YEARS', 'UMALQURA_MONTHS', 'UMALQURA_STARTS', 'PERSIAN_EARLY_YEARS'):
        entries[name] = data[name]
    path = src / 'intl_default_numbering_data.silk'
    d = literals(path)
    systems = re.findall(r'"(\w+)"', re.search(r'SYSTEMS: \[string; \d+\] = \[([^\]]*)\]', path.read_text()).group(1))
    numbering = {}
    for index, locale in enumerate(nul_list(d['locales'])):
        system = systems[d['table'][index]]
        if system != 'latn':
            numbering[locale.lower()] = system
    entries['numbering'] = numbering
    entries['numberingLocales'] = [l.lower() for l in nul_list(d['locales'])]
    out['dtmisc'] = entries


def tables(args, out: dict, headers: dict):
    src = args.original / 'silkjs' / 'modules' / 'engine' / 'src'
    silk = args.original.parent / 'silk' if not hasattr(args, 'silkstd') or args.silkstd is None else args.silkstd
    skeletons(src, out)
    glue(src, out)
    periods(src, out)
    zones(src, out)
    misc(src, silk, out)
    for name in ('dtskel', 'dtglue', 'dtperiod', 'dtzone', 'dtmisc'):
        headers[name] = HEADER

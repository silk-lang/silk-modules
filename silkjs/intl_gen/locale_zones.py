"""Intl.Locale tables: the first IANA zone of each region, as the original Silk's
temporal_timezone_data.silk lists it (Intl.Locale.prototype.getTimeZones)."""
import json
import re

ZONE_HEADER = '''Silk f87d615 temporal_timezone_data.silk (IANA tzdata 2026f, zone.tab).
IANA time zone data is in the public domain.'''


def _blob(source: str, function: str, name: str) -> bytes:
    body = source.split('pub fn %s(' % function, 1)[1]
    literal = re.search(r'let %s = b"((?:[^"\\]|\\.)*)"' % name, body).group(1)
    return bytes(int(h, 16) for h in re.findall(r'\\x([0-9a-fA-F]{2})', literal))


def _strings(source: str, function: str, count: int):
    offsets = _blob(source, function, 'offsets')
    data = _blob(source, function, 'data')
    read = lambda i: offsets[2 * i] + offsets[2 * i + 1] * 256
    return [data[read(i):read(i + 1)] for i in range(count)]


def tables(args, out, headers):
    path = args.original / 'silkjs' / 'modules' / 'engine' / 'src' / 'temporal_timezone_data.silk'
    source = path.read_text()
    count = int(re.search(r'ti_tz_region_count: i32 = (\d+)', source).group(1))
    regions = _strings(source, 'tzRegionName', count)
    zones = _strings(source, 'tzRegionZones', count)
    entries = {}
    for region, raw in zip(regions, zones):
        first = raw.split(b'\0')[0].decode()
        if first:
            entries[region.decode()] = json.dumps(first)
    out['regionZone'] = entries
    headers['regionZone'] = ZONE_HEADER

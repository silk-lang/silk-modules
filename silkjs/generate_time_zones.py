#!/usr/bin/env python3
"""Generates time_zone_data.silk, the time zone database of the engine.

Zone and alias names come from the original engine's
temporal_timezone_data.silk (IANA tzdata 2026f) and the rules from the
TZif files of the time zone bundle of the original Silk standard library, the
same two sources the original reads. Run from the repository root:

  python3 silkjs/generate_time_zones.py ../modules/silkjs/modules/engine/src/temporal_timezone_data.silk ../silk/stdlib/silk/time/data/tzdb.bin

Each zone is stored as a byte string: the count and values of its UTC
offsets, then its explicit transitions (zigzag varint seconds, the first
absolute and the rest as deltas, each followed by an offset index), then
the index of the offset before the first transition, then the POSIX rule
that continues after the last transition.
"""
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def original_tables(path):
    text = Path(path).read_text()
    tables = {}
    for name in ('tzZoneName', 'tzAliasName', 'tzRegionName', 'tzRegionZones', 'tzAliasCanonicalId'):
        body = text[text.index('pub fn ' + name + '('):]
        body = body[:body.index('\n}\n')]
        strings = [bytes(int(h, 16) for h in re.findall(r'\\x([0-9a-f]{2})', s))
                   for s in re.findall(r'b"((?:\\x[0-9a-f]{2})*)"', body)]
        tables[name] = strings
    def entries(name):
        offsets, data = tables[name]
        n = len(offsets) // 2 - 1
        at = lambda i: offsets[2 * i] + offsets[2 * i + 1] * 256
        return [data[at(i):at(i + 1)].decode() for i in range(n)]
    canonical_raw = tables['tzAliasCanonicalId'][0]
    canonical = [canonical_raw[2 * i] + canonical_raw[2 * i + 1] * 256 for i in range(len(canonical_raw) // 2)]
    zones = entries('tzZoneName')
    aliases = entries('tzAliasName')
    regions = entries('tzRegionName')
    region_zones = entries('tzRegionZones')
    count = lambda key: int(re.search(r'pub const ' + key + r': i32 = (\d+)', text).group(1))
    assert len(zones) == count('ti_tz_zone_count'), len(zones)
    assert len(aliases) == count('ti_tz_alias_count')
    assert len(regions) == count('ti_tz_region_count')
    return zones, aliases, canonical[:len(aliases)], regions, region_zones


def bundle(path):
    d = Path(path).read_bytes()
    assert d[:8] == b'SILKTZ1\0'
    u = lambda o: struct.unpack('>I', d[o:o + 4])[0]
    ro, rl = u(8), u(12)
    nc, no = u(16), u(20)
    dc, do = u(24), u(28)
    data = [struct.unpack('>II', d[do + 8 * i:do + 8 * i + 8]) for i in range(dc)]
    files = {}
    for i in range(nc):
        o, l, idx = struct.unpack('>III', d[no + 12 * i:no + 12 * i + 12])
        o2, l2 = data[idx]
        files[d[o:o + l].decode()] = d[o2:o2 + l2]
    return d[ro:ro + rl].decode(), files


def tzif(b):
    def counts(p):
        return struct.unpack('>6I', b[p + 20:p + 44])
    isutc, isstd, leap, timecnt, typecnt, charcnt = counts(0)
    p = 44 + timecnt * 5 + typecnt * 6 + charcnt + leap * 8 + isstd + isutc
    isutc, isstd, leap, timecnt, typecnt, charcnt = counts(p)
    p += 44
    times = struct.unpack('>%dq' % timecnt, b[p:p + 8 * timecnt]); p += 8 * timecnt
    indices = list(b[p:p + timecnt]); p += timecnt
    types = [struct.unpack('>iBB', b[p + 6 * i:p + 6 * i + 6]) for i in range(typecnt)]; p += 6 * typecnt
    p += charcnt + leap * 12 + isstd + isutc
    footer = b[p + 1:b.index(b'\n', p + 1)].decode()
    return times, indices, types, footer


def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7f
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def zigzag(n):
    return varint((n << 1) if n >= 0 else ((-n << 1) - 1))


class Posix:
    def __init__(self, text):
        self.text, self.at = text, 0

    def peek(self):
        return self.text[self.at] if self.at < len(self.text) else ''

    def eat(self, c):
        if self.peek() == c:
            self.at += 1
            return True
        return False

    def name(self):
        if self.eat('<'):
            end = self.text.index('>', self.at)
            self.at = end + 1
        else:
            while self.peek().isalpha():
                self.at += 1

    def clock(self):
        sign = -1 if self.eat('-') else 1
        if sign == 1:
            self.eat('+')
        parts = re.match(r'(\d+)(?::(\d+))?(?::(\d+))?', self.text[self.at:])
        self.at += parts.end()
        h, m, s = (int(x) if x else 0 for x in parts.groups())
        return sign * (h * 3600 + m * 60 + s)

    def date(self):
        if self.eat('M'):
            m = re.match(r'(\d+)\.(\d)\.(\d)', self.text[self.at:])
            self.at += m.end()
            rule = [0, int(m.group(1)), int(m.group(2)), int(m.group(3))]
        elif self.eat('J'):
            m = re.match(r'\d+', self.text[self.at:])
            self.at += m.end()
            rule = [1, 0, 0, int(m.group(0))]
        else:
            m = re.match(r'\d+', self.text[self.at:])
            self.at += m.end()
            rule = [2, 0, 0, int(m.group(0))]
        rule.append(self.clock() if self.eat('/') else 7200)
        return rule


def encode_rule(footer):
    if not footer:
        return b'\x00'
    p = Posix(footer)
    p.name()
    standard = -p.clock()
    if p.at == len(footer):
        return b'\x01' + zigzag(standard)
    p.name()
    daylight = standard + 3600
    if p.peek() != ',':
        daylight = -p.clock()
    assert p.eat(',')
    start = p.date()
    assert p.eat(',')
    end = p.date()
    assert p.at == len(footer), footer
    out = bytearray(b'\x02' + zigzag(standard) + zigzag(daylight))
    for kind, month, week, day, time in (start, end):
        out += bytes([kind, month, week]) + varint(day) + zigzag(time)
    return bytes(out)


def encode_zone(raw):
    times, indices, types, footer = tzif(raw)
    offsets = []
    for utoff, _, _ in types:
        if utoff not in offsets:
            offsets.append(utoff)
    remap = [offsets.index(t[0]) for t in types]
    # The offset before the first transition is that of the first
    # non-daylight type, as in RFC 9636.
    initial = 0
    for i, t in enumerate(types):
        if not t[1]:
            initial = i
            break
    out = bytearray(varint(len(offsets)))
    for o in offsets:
        out += zigzag(o)
    # Drop transitions that do not change the offset.
    kept = []
    previous = offsets[remap[initial]]
    for when, idx in zip(times, indices):
        if offsets[remap[idx]] != previous:
            kept.append((when, remap[idx]))
            previous = offsets[remap[idx]]
    out += varint(len(kept))
    last = 0
    for i, (when, idx) in enumerate(kept):
        out += zigzag(when - last) + bytes([idx])
        last = when
    out.append(remap[initial])
    out += encode_rule(footer)
    return bytes(out)


def literal(data):
    # A hex escape is greedy, so a raw hex digit never follows one.
    out = []
    escaped = False
    for b in data:
        c = chr(b)
        safe = b < 128 and (c.isalnum() or c in ' /_+-.,:;=<>()!#%&*~@^|[]')
        if safe and not (escaped and c in '0123456789abcdefABCDEF'):
            out.append(c)
            escaped = False
        else:
            out.append('\\x%02x' % b)
            escaped = True
    return '"' + ''.join(out) + '"'


def table(name, items):
    data = b''.join(items)
    offsets = [0]
    for item in items:
        offsets.append(offsets[-1] + len(item))
    raw = b''.join(struct.pack('<I', o) for o in offsets)
    return (f'const {name}_DATA: str = {literal(data)}\n'
            f'const {name}_OFFSETS: str = {literal(raw)}\n')


def main():
    zones, aliases, canonical, regions, region_zones = original_tables(sys.argv[1])
    release, files = bundle(sys.argv[2])
    rules = []
    for name in zones:
        if name in files:
            rules.append(encode_zone(files[name]))
        elif name == 'Factory':
            # Not a real zone, and not in the bundle: UTC without transitions.
            rules.append(b'\x01\x00\x00\x00\x01\x00')
        else:
            raise SystemExit('no rules for ' + name)
    names = zones + aliases
    targets = list(range(len(zones))) + canonical
    target_bytes = b''.join(struct.pack('<H', t) for t in targets)
    out = ['// Generated by generate_time_zones.py. Do not edit.\n',
           f'// IANA tzdata {release}: zone and alias names of the original engine\n',
           '// (temporal_timezone_data.silk) and rules from the TZif files of the\n',
           '// the original Silk standard library bundle. IANA time zone data is in the public domain.\n',
           f'pub const RELEASE: str = "{release}"\n',
           f'pub const ZONE_COUNT: usize = {len(zones)}\n',
           f'pub const NAME_COUNT: usize = {len(names)}\n',
           f'pub const REGION_COUNT: usize = {len(regions)}\n',
           table('NAME', [n.encode() for n in names]),
           f'const NAME_TARGETS: str = {literal(target_bytes)}\n',
           table('RULE', rules),
           table('REGION', [r.encode() for r in regions]),
           table('REGION_ZONES', [z.encode() for z in region_zones]),
           '''
fn read32(data: str<'static>, at: usize) -> usize {
  return @cast<usize>(data[at]) | (@cast<usize>(data[at+1]) << 8) | (@cast<usize>(data[at+2]) << 16) | (@cast<usize>(data[at+3]) << 24)
}
fn slice(data: str<'static>, offsets: str<'static>, index: usize) -> str<'static> {
  return data[read32(offsets, index*4)..read32(offsets, index*4+4)]
}
/// The name with table index `index`. Zones come first, then aliases.
pub fn name(index: usize) -> str<'static> { return slice(NAME_DATA, NAME_OFFSETS, index) }
/// The zone that name `index` denotes.
pub fn target(index: usize) -> usize {
  return @cast<usize>(NAME_TARGETS[index*2]) | (@cast<usize>(NAME_TARGETS[index*2+1]) << 8)
}
/// The encoded rules of zone `zone`.
pub fn rules(zone: usize) -> str<'static> { return slice(RULE_DATA, RULE_OFFSETS, zone) }
/// A region code and the zone names it uses, separated by spaces.
pub fn region(index: usize) -> str<'static> { return slice(REGION_DATA, REGION_OFFSETS, index) }
pub fn regionZones(index: usize) -> str<'static> { return slice(REGION_ZONES_DATA, REGION_ZONES_OFFSETS, index) }
'''.lstrip('\n')]
    (ROOT / 'time_zone_data.silk').write_text(''.join(out))
    print('zones', len(zones), 'names', len(names), 'rule bytes', sum(len(r) for r in rules))


if __name__ == '__main__':
    main()

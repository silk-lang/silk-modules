"""NumberFormat and PluralRules tables, from the original SilkJS engine.

  plural     lowercase CLDR locale -> [cardinal, ordinal, ranges] rule set
             ids (null when CLDR has none); '#<id>' -> the rule set:
             cardinal and ordinal sets are [[category, [[relation, ...], ...]], ...]
             with relation [operand, modulus, negated, [lo, hi, lo, hi, ...]]
             (operands n i v w f t c = 0 1 2 3 4 5 6), range sets are
             [[start, end, result], ...]; categories zero one two few many other
             are 0..5.
  numbering  lowercase CLDR locale -> default numbering system name.
"""
import json
import re
from pathlib import Path

HEADER = '''SilkJS modules f87d615 intl_plural_data.silk and intl_default_numbering_data.silk.
CLDR 48.0.0 data: Unicode License V3, https://www.unicode.org/license.txt'''


def byte_function(text, name):
    match = re.search(r'pub fn ' + name + r'\(\)[^{]*\{\s*return b"((?:[^"\\]|\\.)*)"', text, re.S)
    if not match:
        raise SystemExit('no byte table ' + name)
    body = match.group(1)
    out = bytearray()
    i = 0
    while i < len(body):
        if body[i] == '\\':
            kind = body[i + 1]
            if kind == 'x':
                out.append(int(body[i + 2:i + 4], 16))
                i += 4
                continue
            out.append({'n': 10, 't': 9, '0': 0, '\\': 92, '"': 34}[kind])
            i += 2
            continue
        out.append(ord(body[i]))
        i += 1
    return bytes(out)


def names(blob):
    return [n.decode() for n in blob.split(b'\0')]


def u16(b, at):
    return b[at] | b[at + 1] << 8


def u32(b, at):
    return b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24


def rule_set(rules, at):
    out = []
    count = rules[at]
    at += 1
    for _ in range(count):
        category, alternatives = rules[at], rules[at + 1]
        at += 2
        alts = []
        for _ in range(alternatives):
            relations = rules[at]
            at += 1
            rels = []
            for _ in range(relations):
                operand, modulus, negated, n = rules[at], u32(rules, at + 1), rules[at + 5], rules[at + 6]
                ranges = [u32(rules, at + 7 + k * 4) for k in range(n * 2)]
                rels.append([operand, modulus, negated, ranges])
                at += 7 + n * 8
            alts.append(rels)
        out.append([category, alts])
    return out


def range_set(rules, at):
    count = rules[at]
    return [[rules[at + 1 + k * 3], rules[at + 2 + k * 3], rules[at + 3 + k * 3]] for k in range(count)]


def tables(args, out, headers):
    src = Path(args.original) / 'silkjs' / 'modules' / 'engine' / 'src'
    text = (src / 'intl_plural_data.silk').read_text()
    locales = names(byte_function(text, 'locales'))
    offsets = byte_function(text, 'offsets')
    rules = byte_function(text, 'rules')
    plural = {}
    for index, name in enumerate(locales):
        ids = []
        for kind in range(3):
            offset = u16(offsets, index * 6 + kind * 2)
            if offset == 65535:
                ids.append(None)
                continue
            ids.append(offset)
            plural['#%d' % offset] = range_set(rules, offset) if kind == 2 else rule_set(rules, offset)
        plural[name.lower()] = ids
    out['plural'] = plural
    headers['plural'] = HEADER

    text = (src / 'intl_default_numbering_data.silk').read_text()
    locales = names(byte_function(text, 'locales'))
    table = byte_function(text, 'table')
    systems = re.search(r'pub const SYSTEMS: \[string; \d+\] = \[([^\]]*)\]', text).group(1)
    systems = re.findall(r'"([^"]*)"', systems)
    out['numbering'] = {name.lower(): json.dumps(systems[table[i]]) for i, name in enumerate(locales)}
    headers['numbering'] = HEADER

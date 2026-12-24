"""List public declarations and point reviewers to same-name candidates in Silk.

Reads the CSV from silk task inventory on stdin. The two checkouts must contain
the source paths used to create that inventory. A match is a search result,
never a parity assertion.
"""
import argparse
import csv
from collections import defaultdict
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
# Restrict the search to declaration heads at the start of a line. Skip fields,
# imports, examples in doc comments and bare extern declarations.
HEAD = re.compile(
    rb'^\s*(?:pub\s+|(?=export\s+"C"))'
    rb'(?:(?:effect|unsafe|owned|static|async|inline|extern|export|"C")\s+)*'
    rb'(fn|struct|interface|enum|union|const|type)\s+([A-Za-z_]\w*)\b'
)


def declarations(file):
    with file.open('rb') as lines:
        for line_num, line in enumerate(lines, 1):
            match = HEAD.match(line)
            if match:
                yield line_num, match[1].decode(), match[2].decode()


def candidates(directory):
    index = defaultdict(list)
    for file in sorted((ROOT / directory).rglob('*.silk')):
        name = file.relative_to(ROOT)
        if any(part.startswith('.') or part == 'build' for part in name.parts):
            continue
        if file.stem in ('tasks', 'bench', 'tests') or file.stem.endswith('_tests'):
            continue
        for line, kind, symbol in declarations(file):
            index[kind, symbol].append(f'{name}:{line}')
    return index


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('modules', type=Path, help='Silk modules checkout')
    args = parser.parse_args()
    inventory = csv.DictReader(sys.stdin)
    if not inventory.fieldnames or 'original_file' not in inventory.fieldnames:
        parser.error('expected the output of silk task inventory on stdin')
    indexes = {}
    out = csv.writer(sys.stdout, lineterminator='\n')
    out.writerow(['original_file', 'line', 'package', 'kind', 'name',
                  'manifest_coverage', 'silk_directories', 'same_name_locations'])
    for row in inventory:
        dirs = row['silk_directories'].split()
        for directory in dirs:
            if directory not in indexes:
                indexes[directory] = candidates(directory)
        for line, kind, symbol in declarations(args.modules / row['original_file']):
            hits = dict.fromkeys(location for directory in dirs
                                 for location in indexes[directory].get((kind, symbol), ()))
            out.writerow([row['original_file'], line, row['package'], kind, symbol,
                          row['manifest_coverage'], row['silk_directories'], ' '.join(hits)])


if __name__ == '__main__':
    main()

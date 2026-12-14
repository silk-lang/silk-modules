#!/usr/bin/env python3
"""Run the font-parse API suites using the original fixture bytes."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def fixtures(source):
    groups = {'variation': ('fontMaterialSymbolsSubset', 'fontNamesOnly'),
              'aat': ('four', 'eighteen', 'fortyOne', 'one', 'thirtyFour', 'otKern0', 'aatKern0', 'kern2')}
    literal = r'b"((?:\\x[0-9a-fA-F]{2})+)"'
    for group, names in groups.items():
        text = (source/f'modules/parse/src/generated_{group}_fixtures.silk').read_text()
        for name in names:
            pattern = r"pub fn " + name + r"\(\) -> &'static \[u8\] \{\s*return " + literal
            match = re.search(pattern, text)
            if not match:
                raise ValueError(f'{name} is missing from the {group} fixtures')
            yield name, bytes.fromhex(match[1].replace('\\x', ''))
    text = (source/'modules/parse/src/kerning_tests.silk').read_text()
    count = 0
    for name, section in re.findall(r'test effect fn (\w+)\(\)(.*?)\n}', text, re.S):
        if name.startswith('parseSubtable') or name == 'format3':
            match = re.search(literal, section)
            if not match:
                raise ValueError(f'{name} kerning bytes missing')
            yield name, bytes.fromhex(match[1].replace('\\x', ''))
            count += 1
    if count != 10:
        raise ValueError(f'expected ten standalone kerning tables, found {count}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Silk lib/fonts directory')
    parser.add_argument('--vel', default=os.environ.get('VEL', 'vel'))
    parser.add_argument('--backend', choices=('direct', 'llvm', 'both'), default='both')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='font-suites-') as folder:
        work = Path(folder)
        inputs = []
        for name, data in fixtures(args.source):
            (work/name).write_bytes(data)
            inputs.append((name, work/name))
        for backend in ('direct', 'llvm') if args.backend == 'both' else (args.backend,):
            exe = work/backend
            subprocess.run([args.vel, '--root', '.', f'--backend={backend}', '-O3', '-o', exe,
                            'fonts/parse_harness/suite_tests.vel'], check=True, cwd=ROOT)
            subprocess.run([exe], check=True)
            for name, path in inputs:
                subprocess.run([exe, name, path], check=True)
            print(backend, 'passed glyph sources, metrics, outlines, feature variations, morx and kerning')


if __name__ == '__main__':
    main()

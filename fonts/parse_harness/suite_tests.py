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


def varc_fixtures(source):
    """Pair the source VARC fonts with Fontations' independent drawing results."""
    root = source/'modules/parse/src'
    def values(path):
        return dict(re.findall(r'pub fn (\w+)\(\).*?return b"([^"]+)"', path.read_text(), re.S))
    fonts = values(root/'generated_misc_table_fixtures.silk')
    bounds = values(root/'generated_model_fixtures.silk')
    for name in ('Cjk', 'Conditionals', 'Static', 'DeltaPrecision'):
        glyphs = bounds['varc' + name.removeprefix('Delta') + 'DrawnBounds']
        yield name, bytes.fromhex(fonts['varc' + name + 'Font'].replace('\\x', '')), bytes.fromhex(glyphs.replace('\\x', ''))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Silk lib/fonts directory')
    parser.add_argument('--silk', default=os.environ.get('SILK', 'silk'))
    parser.add_argument('--backend', choices=('direct', 'llvm', 'both'), default='both')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='font-suites-') as folder:
        work = Path(folder)
        inputs = []
        for name, data in fixtures(args.source):
            (work/name).write_bytes(data)
            inputs.append((name, work/name))
        varc = []
        for name, data, bounds in varc_fixtures(args.source):
            font, reference = work/name, work/(name + '.bounds')
            font.write_bytes(data)
            reference.write_bytes(bounds)
            varc.append((name, font, reference))
        for backend in ('direct', 'llvm') if args.backend == 'both' else (args.backend,):
            exe = work/backend
            subprocess.run([args.silk, '--root', '.', f'--backend={backend}', '-O3', '-o', exe,
                            'fonts/parse_harness/suite_tests.silk'], check=True, cwd=ROOT)
            subprocess.run([exe], check=True)
            for name, path in inputs:
                subprocess.run([exe, name, path], check=True)
            for case in varc:
                subprocess.run([exe, *case], check=True)
            print(backend, 'passed glyph sources, metrics, outlines, feature variations, morx, kerning and VARC')


if __name__ == '__main__':
    main()

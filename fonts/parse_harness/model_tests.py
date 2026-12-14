#!/usr/bin/env python3
"""Check model APIs on the original Fontations fixture bytes via the pinned Silk source."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import tempfile

import metric_fixtures

ROOT = Path(__file__).resolve().parents[2]

GROUPS = {
    'model': '''tinos materialSymbols mplusVertical negativeVarAdvances verticalCff2 namesOnly amstelvar hvarNames ahem cmap12Font cmap14Font cmapSymbolFont cmap6Font vazirmatn vorgFont
        notoEmoji notoSansJp dmapBatch dmapMappings dmapOnly symbolNotdef macRoman unicodeFormat0
        cmap15Order0 cmap15Order1 cmap15Delta0 cmap15Delta1 dmap15Only'''.split(),
    'variation': ['fontVorg', 'fontCubicGlyf', 'fontLinearGradientRectColr1', 'fontVazirmatnVarTrimmed'],
    'cff': ['notoSerifFont', 'notoSerifTable'],
}


def fixtures(source):
    yield from metric_fixtures.fixtures()
    for group, names in GROUPS.items():
        path = source / f'modules/parse/src/generated_{group}_fixtures.silk'
        values = dict(re.findall(r'pub fn (\w+)\(\).*?return b"([^"]+)"', path.read_text(), re.S))
        if group == 'model':
            def raw(name):
                return bytes.fromhex(values[name].replace('\\x', ''))
            for name, font in [('glyfDrawnBounds', 'vazirmatn'), ('cffDrawnBounds', 'notoSansJp'),
                               ('cff2DrawnBounds', 'verticalCff2')]:
                yield name, raw(font) + raw(name)
            vorg = metric_fixtures.table(raw('vorgFont'), b'VORG')
            yield 'mixedVorg', raw('verticalCff2') + vorg + len(vorg).to_bytes(4, 'big')
        for name in names:
            yield name, bytes.fromhex(values[name].replace('\\x', ''))


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Silk lib/fonts directory')
    parser.add_argument('--vel', default=os.environ.get('VEL', 'vel'))
    parser.add_argument('--backend', choices=['direct', 'llvm', 'both'], default='both')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='font-model-') as folder:
        work = Path(folder)
        inputs = []
        for name, data in fixtures(args.source):
            path = work / name
            path.write_bytes(data)
            inputs.append((name,path))
        for backend in ('direct', 'llvm') if args.backend == 'both' else (args.backend,):
            exe = work / backend
            subprocess.run([args.vel, '--root', '.', f'--backend={backend}', '-O3', '--cfg', 'allocChecks',
                            '-o', exe, 'fonts/parse_harness/model_tests.vel'], check=True, cwd=ROOT)
            for name, path in inputs:
                subprocess.run([exe, name, path], check=True)
            print(f'{backend} passed {len(inputs)} model fixtures')


if __name__ == '__main__':
    run()

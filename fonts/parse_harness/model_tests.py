#!/usr/bin/env python3
"""Check model APIs on the original Fontations fixture bytes via the pinned original Silk source."""
import argparse
import os
from pathlib import Path
import re
from struct import unpack_from
import subprocess
import tempfile

import metric_fixtures

ROOT = Path(__file__).resolve().parents[2]

GROUPS = {
    'model': '''tinos materialSymbols mplusVertical negativeVarAdvances verticalCff2 namesOnly amstelvar hvarNames ahem cmap12Font cmap14Font cmapSymbolFont cmap6Font vazirmatn vorgFont
        notoEmoji notoSansJp dmapBatch dmapMappings dmapOnly symbolNotdef macRoman unicodeFormat0
        cmap15Order0 cmap15Order1 cmap15Delta0 cmap15Delta1 dmap15Only'''.split(),
    'misc_table': ['embeddedBitmaps', 'cbdtFont', 'mathTable', 'variableColrFont', 'unclippedColrFont', 'colrEmptyColorLineFont'],
    'variation': ['fontVorg', 'fontCubicGlyf', 'fontLinearGradientRectColr1', 'fontVazirmatnVarTrimmed', 'fontGvarUseMyMetrics'],
    'cff': ['notoSerifFont', 'iconsFont', 'cantarellFont', 'notoSerifTable'],
}


def postscript(source):
    text = (source / 'modules/parse/src/generated_ps_data.silk').read_text()
    tables = {name: bytes.fromhex(data.replace('\\x', '')) for name, data in
              re.findall(r'fn (\w+)\(\).*?return b"([^"]+)"', text, re.S)}
    offsets = unpack_from('>392I', tables['stringsOffsets'])
    data = tables['stringsData']
    expected = bytearray()
    for i, start in enumerate(offsets[:-1]):
        expected += bytes([offsets[i+1] - start]) + data[start:offsets[i+1]]
    for table in ('expertCharsetData', 'expertSubsetCharsetData'):
        expected += tables[table][:128]
    for table in ('standardEncoding', 'expertEncoding'):
        expected += tables[table]
    tests = (source / 'modules/parse/src/cff_basic_tests.silk').read_text()
    encodings = ['Standard', 'Expert', 'IsoLatin1']
    entries = re.findall(r'PredefinedEncoding.name\(&PredefinedEncoding\.(\w+), (\d+)\) == "([^"]+)"', tests)
    if len(entries) < 200:
        raise ValueError('incomplete predefined encoding cases')
    for kind, code, name in entries:
        expected += bytes([encodings.index(kind), int(code), len(name)]) + name.encode()
    yield 'psData', expected
    for v2 in range(2):
        for width, count in enumerate([4, 64, 128, 256], 1):
            data = bytearray([v2]) + count.to_bytes(4 if v2 else 2, 'big') + bytes([width])
            for i in range(count + 1):
                data += (1 + 5*i*(i+1)).to_bytes(width, 'big')
            for i in range(count):
                data += bytes([i]) * (10*(i+1))
            yield f'psIndex{v2}{width}', data


def with_reference(font, expected):
    return len(font).to_bytes(4, 'big') + font + expected


def fixtures(source):
    yield from postscript(source)
    yield from metric_fixtures.fixtures()
    yield from metric_fixtures.variation_fixtures()
    for group, names in GROUPS.items():
        path = source / f'modules/parse/src/generated_{group}_fixtures.silk'
        values = dict(re.findall(r'pub fn (\w+)\(\).*?return b"([^"]+)"', path.read_text(), re.S))
        if group == 'misc_table':
            def misc(name):
                return bytes.fromhex(values[name].replace('\\x', ''))
            for key in values:
                if key.startswith('varc') and not key.endswith('Font'):
                    yield 'vm-' + key[4:], ((len(misc(key)).to_bytes(4, 'big') + misc(key) + material)
                                             if key == 'varcCycle' else misc(key))
            for name, font in (
                ('varcCjk', 'varcCjkFont'), ('varcStatic', 'varcStaticFont'),
                ('varcConditionals', 'varcConditionalsFont'), ('varcPrecision', 'varcDeltaPrecisionFont'),
                ('colorVariable', 'variableColrFont'), ('colorMoved', 'variableColrFont'),
                ('colorHalf', 'variableColrFont'), ('colorStatic', 'colrFont'), ('colorV0', 'colrV0Font'),
                ('colorNoClip', 'unclippedColrFont'), ('colorGradient', 'gradientFont'),
                ('ordersCbdt', 'cbdtFont'), ('ordersColr', 'variableColrFont'), ('ordersVarc', 'varcCjkFont'),
                ('bitmap64', 'cbdtMissingGlyph2At16'),
            ):
                yield 'ext-' + name, with_reference(misc(font), references[name])
            yield 'ext-bitmap', with_reference(misc('cbdtFont'), references['bitmapLargest']
                                               + references['bitmap12'] + tinos)
            for name in ('colrInvalidCubicFont', 'colrValidCubicFont'):
                yield 'ext-' + name, with_reference(misc(name), b'')
            yield 'vm-Cjk', misc('varcCjkFont')
            yield 'misc-base', misc('hangingScripts') + misc('ideographicScripts') + misc('baseTable')
            yield 'misc-meta', misc('simpleMeta')
            yield 'misc-cpal', metric_fixtures.table(misc('gradientFont'), b'CPAL')
            cv = metric_fixtures.table(misc('cvarFont'), b'cvar')
            axes = metric_fixtures.table(misc('cvarFont'), b'fvar')[8:10]
            yield 'misc-cvar', (axes + len(cv).to_bytes(4, 'big') + cv + misc('cvarScaledExpected')
                                + misc('cvarRawExpected'))
        if group == 'variation':
            for table, aux in (("vazirmatnHvar","vazirmatnMaxp"), ("truncatedHvar","truncatedMaxp"),
                               ("notoVvar","notoMaxp"), ("amstelvarMvar",None), ("colrColr","colrFvar")):
                encoded = (values[aux] if aux else "") + values[table]
                yield "ivs-" + table, bytes.fromhex(encoded.replace("\\x", ""))
            for name in ('vazirmatn', 'checker', 'amstelvar'):
                fvar = bytes.fromhex(values[name + 'Fvar'].replace('\\x', ''))
                avar = bytes.fromhex(values[name + 'Avar'].replace('\\x', ''))
                yield 'axis-' + name, len(fvar).to_bytes(4, 'big') + fvar + avar
            yield 'gvarSkia', bytes.fromhex((values['skiaSharedTuples'] + values['skiaGlyphI']).replace('\\x', ''))
        if group == 'cff':
            for key, name in (('notoSerifFont', 'ordersCff'), ('cantarellFont', 'ordersCantarell'),
                              ('cantarellFont', 'ordersCantarell650')):
                font = bytes.fromhex(values[key].replace('\\x', ''))
                yield 'ext-' + name, with_reference(font, references[name])
            for key in ('notoSerifTable', 'cantarellTable', 'iconsTable', 'iconsMatrixTable', 'exampleCff2',
                        'notoSansCffTable', 'notoSansCff2Table'):
                value = bytes.fromhex(values[key].replace('\\x', ''))
                if key == 'notoSansCff2Table':
                    font = bytes.fromhex(values['notoSansCff2Font'].replace('\\x', ''))
                    value = metric_fixtures.table(font, b'fvar')[8:10] + value
                yield 'cff-' + key, value
        if group == 'model':
            def raw(name):
                return bytes.fromhex(values[name].replace('\\x', ''))
            for name, font in [('glyfDrawnBounds', 'vazirmatn'), ('cffDrawnBounds', 'notoSansJp'),
                               ('cff2DrawnBounds', 'verticalCff2')]:
                yield name, raw(font) + raw(name)
            references = {key[:-11]: raw(key) for key in values if key.endswith('DrawnBounds')}
            material = raw('materialSymbols')
            tinos = raw('tinos')
            yield 'ext-ordersTinos', with_reference(tinos, references['ordersTinos'])
            yield 'misc-stat', metric_fixtures.table(raw('vazirmatn'), b'STAT')
            vorg = metric_fixtures.table(raw('vorgFont'), b'VORG')
            yield 'mixedVorg', raw('verticalCff2') + vorg + len(vorg).to_bytes(4, 'big')
        for name in names:
            yield name, bytes.fromhex(values[name].replace('\\x', ''))


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Silk lib/fonts directory')
    parser.add_argument('--silk', default=os.environ.get('SILK', 'silk'))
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
            subprocess.run([args.silk, '--root', '.', f'--backend={backend}', '-O3', '--cfg', 'allocChecks',
                            '-o', exe, 'fonts/parse_harness/model_tests.silk'], check=True, cwd=ROOT)
            for name, path in inputs:
                subprocess.run([exe, name, path], check=True)
            print(f'{backend} passed {len(inputs)} model fixtures')


if __name__ == '__main__':
    run()

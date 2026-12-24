#!/usr/bin/env python3
"""Compare font-shape-test-harness option handling, tracing and suite output."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
GOLDEN = HERE/'expected.sha256'
sys.path.insert(0, str(HERE.parent/'parse_harness'))
import wide_axes
import many_lookups
TARGET = 'font-shape-test-harness'
SERIF = 'NotoSerif-Regular.subset.ttf'
SANS = 'NotoSans-Regular.subset.ttf'
ARABIC = 'Amiri-Regular.subset.ttf'


def reference(src, work):
    for pkg in ('modules/types', 'modules/parse', 'modules/shape', TARGET):
        dest = work/pkg
        dest.mkdir(parents=True)
        shutil.copyfile(src/pkg/'silk.toml', dest/'silk.toml')
        shutil.copytree(src/pkg/'src', dest/'src')
    subprocess.run([os.environ.get('ORIGINAL_SILKC', 'silkc'), 'build', '--ignore-silk-version', '--release'],
                   cwd=dest, check=True)
    binary, = (dest/'build').glob('*/release/'+TARGET)
    return binary


def fixture(work):
    source = HERE.parent/'fixtures'
    for font in (SANS, SERIF, ARABIC, 'RobotoFlex.subset.ttf'):
        shutil.copyfile(source/font, work/font)
    for name, data in [*wide_axes.fonts(), *many_lookups.fonts()]:
        (work/name).write_bytes(data)
    root = work/'modules/shape/test-data/harfrust/harfrust'
    (root/'tests/fonts').mkdir(parents=True)
    shutil.copyfile(source/SERIF,root/'tests/fonts'/SERIF)
    record = ('tests/fonts/'+SERIF, 'A', '--no-glyph-names', '[34=0+705]')
    fields = ['first', *record, 'last', *record]
    suite = b'HRS1'+struct.pack('>I', 2)
    for field in fields:
        raw = field.encode()
        suite += struct.pack('>I', len(raw))+raw
    (work/'test.bin').write_bytes(suite)
    (work/'short.bin').write_bytes(suite[:-2])
    (work/'extra.bin').write_bytes(suite+b'!')
    (work/'bad.bin').write_bytes(b'wrong header')
    (work/'known.txt').write_text('\nlast\n')
    (work/'sample.txt').write_text('office AVATAR\nfile\né\n', encoding='utf-8')
    (work/'invalid.txt').write_bytes(b'\xff')


def cases():
    yield 'usage', []
    yield 'help', ['--help']
    yield 'version', ['--version']
    yield 'bad-mode', [SERIF]
    yield 'invalid', [SERIF, 'A', '--not-an-option']
    yield 'bad-font', ['bad.bin', 'A']
    yield 'bad-utf8', [SERIF, '--text-file=invalid.txt']
    yield 'file', [SERIF, '--text-file=sample.txt']
    yield 'empty', [SERIF, '']
    yield 'default', [SERIF, 'office AVATAR']
    yield 'features', [SERIF, 'ffi AV', '--features=-liga,-kern']
    yield 'trace', [SERIF, 'office AVATAR', '--trace', '--no-glyph-names']
    yield 'arabic', [ARABIC, 'مرحبا', '--direction=rtl', '--script=Arab', '--language=ar']
    yield 'clusters', [SANS, 'é ç', '--utf8-clusters', '--show-flags']
    yield 'variations', ['RobotoFlex.subset.ttf', 'AV', '--variations=wght=700', '--show-extents']
    # More than 64 axes and settings. Only the TrueType outlines have extents here.
    def every(axes, value):
        return ','.join(f'a{i:03d}={value}' for i in range(axes))
    yield 'wide-default', ['wide-65.ttf', 'AB', '--show-extents']
    yield 'wide-65', ['wide-65.ttf', 'AB', '--variations='+every(65, 1), '--show-extents']
    yield 'wide-129', ['wide-129.ttf', 'AB', '--variations='+every(129, 0.75), '--show-extents']
    yield 'wide-later', ['wide-129.ttf', 'AB', '--variations='+every(129, 1)+',a128=0.25', '--show-extents']
    yield 'wide-high', ['wide-129.ttf', 'AB', '--variations=a128=1,a100=1', '--show-extents']
    yield 'wide-cff2', ['wide-129.otf', 'AB', '--variations='+every(129, 0.75)]
    yield 'wide-trace', ['wide-129.ttf', 'AB', '--variations='+every(129, 1), '--trace', '--no-glyph-names']
    # More than 512 lookup steps, 16384 feature lookups, 64 features and 64
    # language bytes, and the original Silk's limit of 65536 steps per table.
    yield 'lookups-20000', ['lookups-20000.ttf', 'AB']
    yield 'steps-65536', ['steps-65536.ttf', 'AC']
    dummies = ','.join(f'zz{i:02d}' for i in range(69))
    yield 'features-70', ['lookups-20000.ttf', 'AB', '--features='+dummies+',-ccmp[1:]']
    yield 'features-off', ['lookups-20000.ttf', 'AB', '--features='+dummies+',zz99,-ccmp']
    yield 'language-long', [ARABIC, 'مرحبا', '--direction=rtl', '--language=ar-'+'-'.join(['abcdefgh']*9)]
    yield 'language-private', [SERIF, 'office', '--language=en-'+'-'.join(['abcdefgh']*8)+'-x-hbotTRK']
    for key in ('no-positions', 'no-clusters', 'no-advances', 'no-glyph-names', 'show-flags'):
        yield key, [SERIF, 'office', '--'+key]
    yield 'bench', ['--bench', SERIF, 'sample.txt', '3']
    yield 'suite', ['--suite', 'test.bin']
    yield 'filter', ['--suite', 'test.bin', '--filter', 'last']
    yield 'known', ['--suite', 'test.bin', '--known-failures', 'known.txt']
    yield 'none', ['--suite', 'test.bin', '--filter', 'missing']
    for key in ('short', 'extra', 'bad'):
        yield key, ['--suite', key+'.bin']


def compare(tools, cwd, name, args):
    expected = None
    for label, binary in tools.items():
        p = subprocess.run([binary, *args], cwd=cwd, capture_output=True, timeout=300)
        if p.returncode not in (0, 1, 2):
            raise ValueError(f'{label} {name} failed {p.returncode}')
        result = bytes([p.returncode])+p.stdout+b'\0'+p.stderr
        if expected is not None and result != expected:
            at = next((i for i, (a,b) in enumerate(zip(result,expected)) if a != b),
                      min(len(result),len(expected)))
            raise ValueError(f'{label} {name} differs at {at}: '
                             f'{expected[at:at+125]!r} vs {result[at:at+125]!r}')
        expected = result
    return expected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', choices=['direct','llvm','both'], default='both')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--reference', type=Path)
    group.add_argument('--build-reference', type=Path, help='path to modules/lib/fonts')
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--suite', type=Path, help='optional upstream shaping.bin fixture')
    parser.add_argument('--harfrust', type=Path, help='root containing HarfRust tests/fonts')
    opts = parser.parse_args()
    if opts.refresh and not (opts.reference or opts.build_reference):
        parser.error('--refresh requires an original Silk reference')
    if bool(opts.suite) != bool(opts.harfrust):
        parser.error('--suite and --harfrust must be used together')
    with tempfile.TemporaryDirectory(prefix='font-shape-test-') as name:
        work = Path(name)
        tools = {}
        if opts.reference:
            tools['Original'] = opts.reference.resolve()
        elif opts.build_reference:
            tools['Original'] = reference(opts.build_reference, work/'original')
        for backend in ('direct', 'llvm') if opts.backend == 'both' else (opts.backend,):
            tools[backend] = work/backend
            subprocess.run([os.environ.get('SILK', 'silk'), '--root', '.', '--backend='+backend,
                            '-O3', '-o', tools[backend], 'fonts/shape.silk'], cwd=ROOT, check=True)
        fixture(work)
        rows = []
        for label, args in cases():
            output = compare(tools,work,label,args)
            if label == 'suite' and output[0] != 0:
                raise ValueError(f'unexpected suite error {output}')
            rows.append(hashlib.sha256(output).hexdigest()+'  '+label+'\n')
        if opts.refresh:
            GOLDEN.write_text(''.join(rows))
        elif GOLDEN.read_text() != ''.join(rows):
            raise ValueError('Frozen harness results changed')
        print(f'{len(rows)} harness cases passed on {", ".join(tools)}')
        if opts.suite:
            corpus = work/'full'
            link = corpus/'modules/shape/test-data/harfrust/harfrust'
            link.parent.mkdir(parents=True)
            link.symlink_to(opts.harfrust.resolve(), target_is_directory=True)
            shutil.copyfile(opts.suite,corpus/'suite.bin')
            for label, args in [('suite',['--suite','suite.bin']),('regressions',['--regressions'])]:
                output = compare(tools,corpus,label,args)
                if output[0] != 0:
                    raise ValueError(f'{label} failed {output[-180:]!r}')
                print(output[1:-1].decode().strip())


if __name__ == '__main__':
    main()

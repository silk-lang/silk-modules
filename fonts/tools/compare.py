#!/usr/bin/env python3
"""Check font-shape support tools against the original Silk and optionally compare timings."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import statistics
import subprocess
import tempfile
from fixtures import aat_corpora, pair_fonts, state_fonts

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FONTS = HERE.parent / 'fixtures'
GOLDEN = HERE / 'expected.sha256'
SPACE = 'font-shape-space-separable'
WORD = 'font-shape-word-safe'
BENCH = 'font-shape-bench'
TARGETS = (SPACE, WORD, BENCH)
MODES = ('words', 'lines', 'dump-words', 'dump-lines', 'flags-words', 'flags-lines',
         'leans-lines', 'leans-words', 'breaks', 'slices', 'breaks-words', 'slices-words',
         'grow', 'concat')
STATS = re.compile(rb'calls (\d+) glyphs (\d+) ns/call \d+\.\d ns/glyph \d+\.\d checksum (\d+)\n')
SANS = FONTS / 'NotoSans-Regular.subset.ttf'
SERIF = FONTS / 'NotoSerif-Regular.subset.ttf'
ARABIC = FONTS / 'Amiri-Regular.subset.ttf'
JAPANESE = FONTS / 'MPLUS1p-Regular.subset.ttf'


def original(src, work):
    packages = ['modules/shape/tools/space-separable', 'modules/shape/tools/word-safe', 'modules/shape/bench']
    for pkg in ['modules/types', 'modules/parse', 'modules/shape', *packages]:
        (work/pkg).mkdir(parents=True)
        shutil.copyfile(src/pkg/'silk.toml', work/pkg/'silk.toml')
        shutil.copytree(src/pkg/'src', work/pkg/'src')
    for pkg, target in zip(packages, TARGETS):
        flags = ['--release'] if target == BENCH else []
        subprocess.run([os.environ.get('ORIGINAL_SILKC', 'silkc'), 'build', '--ignore-silk-version', *flags],
                       cwd=work/pkg, check=True)
        executable, = (work/pkg/'build').glob('*/' + ('release' if flags else 'dev') + '/' + target)
        shutil.copy2(executable, work/target)
    return work


def build(backend, work):
    output = work/backend
    output.mkdir()
    # Original Silk's --release links with ThinLTO. Match it so that calls between
    # modules, including the standard library, can be inlined.
    lto = ['-flto=thin'] if backend == 'llvm' else []
    for target in TARGETS:
        subprocess.run([os.environ.get('SILK', 'silk'), 'build', '--target', target,
                        f'--backend={backend}', '-O3', *lto], cwd=HERE, check=True)
        shutil.copy2(HERE/'.silk-cache/out'/target, output/target)
    return output


def cases(work):
    fonts = sorted(f for f in FONTS.iterdir() if f.suffix in ('.ttf', '.otf'))
    text = HERE/'words.txt'
    for font in fonts:
        yield 'space-'+font.name, SPACE, [font, 'a é fi 1/2  fraction ¼ مرحبا ']
    yield 'space-empty', SPACE, [SANS]
    yield 'space-usage', SPACE, []
    yield 'space-invalid', SPACE, [text]
    yield 'word-usage', WORD, []
    yield 'word-fonts', WORD, fonts + [text]
    yield 'word-check', WORD, ['--words', text, *fonts]
    yield 'bench-usage', BENCH, []
    yield 'bench-invalid', BENCH, ['words', text, text]
    yield 'bench-face', BENCH, ['dump-lines', str(SANS)+'#0', text]
    for font in (SANS, SERIF, ARABIC, JAPANESE):
        for mode in MODES:
            flags = ['1', '--single-sample'] if mode in ('lines', 'words') else []
            yield mode+'-'+font.name, BENCH, [mode, font, text, *flags]
    sample = work/'aat.txt'
    sample.write_text('A\nABC\nB\nfoo A B\n')
    for font in pair_fonts(SANS.read_bytes(), work):
        for mode in ('flags-lines', 'breaks'):
            yield 'pair-'+mode+'-'+font.name, BENCH, [mode, font, sample]
    for font in state_fonts(SANS.read_bytes(), work):
        for mode in ('leans-lines', 'grow', 'breaks'):
            yield 'aat-'+mode+'-'+font.name, BENCH, [mode, font, sample]


def run(exe, args):
    p = subprocess.run([exe, *args], cwd=ROOT, capture_output=True, timeout=120)
    output = p.stdout
    elapsed = None
    if '--single-sample' in args:
        info = STATS.fullmatch(output)
        timer = re.fullmatch(rb'compute_ns (\d+)\n', p.stderr)
        if p.returncode or not info or not timer:
            raise ValueError(f'{exe} {args} invalid timing result {output!r} {p.stderr!r}')
        output = b' '.join(info.groups())
        elapsed = int(timer[1])
    elif p.returncode not in (0, 1, 2) or p.stderr:
        raise ValueError(f'{exe} {args} failed {p.returncode} {p.stderr!r}')
    elif p.returncode == 2 and output == b'' and args and args[0] != 'words':
        raise ValueError(f'{exe} {args} returned no output')
    return str(p.returncode).encode() + b'\n' + output, elapsed


def verify(work, tools, refresh):
    manifest = []
    for name, target, args in cases(work):
        expected = None
        for label, folder in tools.items():
            output, _ = run(folder/target, args)
            if expected is None:
                expected = output
            elif output != expected:
                index = next((i for i, (a, b) in enumerate(zip(output, expected)) if a != b),
                             min(len(output), len(expected)))
                raise ValueError(f'{label} {name} differs at byte {index}\n'
                                 f'expected {expected[index:index+150]!r}\n'
                                 f'received {output[index:index+150]!r}')
        # Word-safe prints its input paths. Normalize only the checkout
        # prefix in the frozen hashes, after comparing unmodified stdout.
        digest = hashlib.sha256(expected.replace(os.fsencode(ROOT), b'<checkout>')).hexdigest()
        manifest.append(f'{digest}  {name}\n')
    if refresh:
        GOLDEN.write_text(''.join(manifest))
    elif ''.join(manifest) != GOLDEN.read_text():
        raise ValueError('Frozen results changed. Re-run with an original Silk reference.')
    print(f'{len(manifest)} shape tool cases passed on {", ".join(tools)}')


def matrix(fonts):
    if fonts is None:
        return [('latin-prose', SERIF), ('ui-labels', SANS), ('arabic', ARABIC),
                ('cjk', JAPANESE), ('mixed', SANS), ('aat-latin', SANS),
                ('code', SANS), ('devanagari', SANS), ('emoji', SANS), ('scripts', SANS)]
    # Match the 15 corpus/font pairs in modules/shape/bench/run.sh.
    latin = ('Inter-Regular.ttf', 'Roboto-Regular.ttf', 'NotoSans-Regular.ttf',
             'JetBrainsMono-Regular.ttf')
    cjk = fonts/'NotoSansCJKsc-Regular.otf'
    return [(name, fonts/f) for name in ('latin-prose', 'ui-labels') for f in latin] + [
        ('code', fonts/latin[3]), ('cjk', cjk), ('arabic', fonts/'NotoNaskhArabic-Regular.ttf'),
        ('devanagari', fonts/'NotoSansDevanagari-Regular.ttf'),
        ('emoji', fonts/'NotoColorEmoji.ttf'), ('mixed', fonts/latin[2]), ('mixed', cjk)]


def check_output(tools, label, mode, font, corpus):
    flags = None
    for key, directory in tools.items():
        dump, _ = run(directory/BENCH, [mode, font, corpus])
        if not dump.startswith(b'0\n'):
            raise ValueError(f'{key} {label} {mode} failed {dump[-200:]!r}')
        if flags is not None and flags != dump:
            index = next((i for i, (a, b) in enumerate(zip(dump, flags)) if a != b),
                         min(len(dump), len(flags)))
            raise ValueError(f'{key} {label} {mode} differs at byte {index}\n'
                             f'expected {flags[index:index+110]!r}\n'
                             f'received {dump[index:index+110]!r}')
        flags = dump


def check_aat(tools, root, work):
    count = 0
    modes = ('leans-lines', 'breaks', 'slices', 'breaks-words', 'slices-words', 'grow', 'concat')
    for font, corpus in aat_corpora(root, work):
        for mode in modes:
            check_output(tools, font.name, mode, font, corpus)
        count += 1
    if not count:
        raise ValueError('No AAT input fonts found under ' + str(root))
    print(f'{count} HarfRust AAT fonts passed {count * len(modes)} checks')


def check_pairs(tools, fonts, work):
    pool = [chr(i) for i in [*range(32, 127), *range(0x2010, 0x2020)]]
    pool.extend(['ff', 'fi', 'ffi', 'fl', 'ffl'])
    sample = work/'pairs.txt'
    sample.write_text(''.join(f'{a}{b}\n' for a in pool for b in pool), encoding='utf-8')
    for corpus, font in matrix(fonts):
        if corpus == 'latin-prose':
            check_output(tools, font.name, 'flags-lines', font, sample)
            print(f'{font.name} {len(pool)**2} pair runs checked')


def measure(corpora, fonts, tools, rounds, iterations):
    for name, font in matrix(fonts):
        for mode in ('lines', 'words'):
            label = f'{name}/{font.name}/{mode}'
            corpus = corpora/(name+'.txt')
            check_output(tools, label, 'flags-'+mode, font, corpus)
            args = [mode, font, corpus, str(iterations), '--single-sample']
            samples = {key: [] for key in tools}
            expected = None
            for i in range(rounds):
                for key in reversed(tools) if i % 2 else tools:
                    result, ns = run(tools[key]/BENCH, args)
                    if expected is None:
                        expected = result
                    elif expected != result:
                        raise ValueError(f'{key} {label} disagrees {expected!r} {result!r}')
                    samples[key].append(ns)
            timings = ' '.join(f'{key}={statistics.median(ns)/iterations/1e6:.3f}ms'
                                for key, ns in samples.items())
            print(f'{label} {timings}  calls glyphs checksum {expected[2:].decode()}', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', choices=['direct', 'llvm', 'both'], default='both')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--reference', type=Path, help='directory containing the three the original Silk binaries')
    group.add_argument('--build-reference', type=Path, metavar='FONTS', help='modules/lib/fonts source')
    parser.add_argument('--refresh', action='store_true', help='update hashes after exact original Silk comparisons')
    parser.add_argument('--corpora', type=Path, help='optional modules/shape/bench/corpora directory')
    parser.add_argument('--harfrust', type=Path, help='include AAT texts under HARFRUST/tests/shaping')
    parser.add_argument('--fonts', type=Path, help='use the full upstream fetch-fonts.sh matrix')
    parser.add_argument('--rounds', type=int, default=3)
    parser.add_argument('--iterations', type=int, default=5)
    opts = parser.parse_args()
    if opts.fonts and not opts.corpora:
        parser.error('--fonts requires --corpora')
    if opts.refresh and not (opts.reference or opts.build_reference):
        parser.error('--refresh requires an original Silk reference')
    if opts.rounds < 1 or opts.iterations < 1:
        parser.error('--rounds and --iterations must be positive')
    with tempfile.TemporaryDirectory(prefix='font-tools-') as name:
        work = Path(name)
        tools = {}
        if opts.build_reference:
            tools['Original'] = original(opts.build_reference, work/'original')
        elif opts.reference:
            tools['Original'] = opts.reference.resolve()
        for backend in ('direct', 'llvm') if opts.backend == 'both' else (opts.backend,):
            tools[backend] = build(backend, work)
        verify(work, tools, opts.refresh)
        if opts.harfrust:
            check_aat(tools, opts.harfrust.resolve(), work)
        if opts.corpora:
            fonts = opts.fonts.resolve() if opts.fonts else None
            if fonts:
                check_pairs(tools, fonts, work)
            measure(opts.corpora.resolve(), fonts, tools, opts.rounds, opts.iterations)


if __name__ == '__main__':
    main()

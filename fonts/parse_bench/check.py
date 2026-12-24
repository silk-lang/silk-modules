#!/usr/bin/env python3
"""Compare the five font-parse-bench workloads with the original Silk's release build."""
import argparse
from pathlib import Path
import os
import re
import shutil
import statistics
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
GOLDEN = HERE/'checksums.tsv'
TARGET = 'font-parse-bench'
MODES = ('cmap', 'glyf', 'hmtx', 'cff', 'cffsub')


def build_reference(src, work):
    for pkg in ('modules/types', 'modules/parse', 'modules/parse/bench'):
        dest = work/pkg
        dest.mkdir(parents=True)
        shutil.copyfile(src/pkg/'silk.toml', dest/'silk.toml')
        shutil.copytree(src/pkg/'src', dest/'src')
    subprocess.run([os.environ.get('ORIGINAL_SILKC', 'silkc'), 'build', '--ignore-silk-version', '--release'],
                   cwd=dest, check=True)
    binary, = (dest/'build').glob('*/release/'+TARGET)
    return binary


def build(backend, work):
    subprocess.run([os.environ.get('SILK', 'silk'), 'build', '--target', TARGET,
                    '--backend='+backend, '-O3'], cwd=HERE, check=True)
    return Path(shutil.copy2(HERE/'.silk-cache/out'/TARGET, work/backend))


def run(binary, args):
    p = subprocess.run([binary, *args], capture_output=True, timeout=120)
    return p.returncode, p.stdout, p.stderr


def compare(tools, mode, font, iterations, rounds, display):
    elapsed = {key: [] for key in tools}
    checksum = None
    for i in range(rounds):
        for key in reversed(tools) if i % 2 else tools:
            params = [mode, font]
            if iterations:
                params.append(str(iterations))
            status, stdout, stderr = run(tools[key], params)
            if status or not re.fullmatch(rb'[0-9]+\n', stdout):
                raise ValueError(f'{key} {params} failed {status} {stdout} {stderr}')
            if checksum is None:
                checksum = int(stdout)
            if checksum != int(stdout):
                raise ValueError(f'{key} {mode} {font} expected {checksum}, got {stdout!r}')
            if iterations:
                match = re.fullmatch(rb'compute_ns (\d+)\n', stderr)
                if not match:
                    raise ValueError(f'{key} missing compute_ns {stderr!r}')
                elapsed[key].append(int(match[1]))
            elif stderr:
                raise ValueError(f'{key} {mode} {font} unexpected stderr {stderr!r}')
    if display:
        timings = ' '.join(f'{key}={statistics.median(ns)/iterations/1e6:.3f}ms'
                           for key, ns in elapsed.items())
        print(f'{font.name} {mode} {timings} checksum {checksum}', flush=True)
    return checksum


def verify(opts, work, tools):
    fonts = sorted(f for f in (HERE.parent/'fixtures').iterdir() if f.suffix in ('.otf', '.ttf'))
    rows = ['\t'.join(['font', *MODES])]
    for font in fonts:
        values = [compare(tools, mode, font, 0, 1, False) for mode in MODES]
        rows.append('\t'.join([font.name, *map(str, values)]))
        if opts.iterations:
            for mode, value in zip(MODES, values):
                if not value:
                    continue
                total = compare(tools, mode, font, opts.iterations, opts.rounds, True)
                if total != (value * opts.iterations) % (1 << 64):
                    raise ValueError(f'incorrect repetition {mode} {font}')
    text = '\n'.join(rows)+'\n'
    if opts.refresh:
        GOLDEN.write_text(text)
    elif GOLDEN.read_text() != text:
        raise ValueError('Frozen workload checksums changed')
    bad = work/'invalid.ttf'
    bad.write_bytes(b'bad')
    checks = [
        ([], 2, b'', b'usage: font_bench cmap|glyf|hmtx|cff|cffsub FONT [ITERATIONS]\n'),
        (['cmap', bad], 0, b'0\n', b''),
        (['cmap', bad, '1'], 2, b'', b'font_bench: invalid font\n'),
        (['cmap', bad, '0'], 2, b'', b'font_bench: ITERATIONS must be a positive integer\n'),
        (['invalid', fonts[0]], 2, b'', b'font_bench: unknown workload\n'),
        (['cmap', work/'missing.ttf'], 2, b'', b'font_bench: unable to read input\n'),
    ]
    for args, status, stdout, stderr in checks:
        for key, binary in tools.items():
            actual = run(binary,args)
            if actual != (status,stdout,stderr):
                raise ValueError(f'{key} {args} got {actual}')
    print(f'{len(fonts)*len(MODES)} workloads and {len(checks)} CLI cases passed on {", ".join(tools)}')
    if opts.harfrust:
        corpus = sorted((opts.harfrust/'tests/fonts').rglob('*.otf'))
        if not corpus:
            raise ValueError('No OTF files in HarfRust fixture directory')
        for font in corpus:
            for mode in ('cff','cffsub'):
                compare(tools, mode, font, 0, 1, False)
        print(f'{len(corpus)} HarfRust OTF files passed cff and cffsub')
    if opts.fonts:
        corpus = sorted(f for f in opts.fonts.iterdir() if f.suffix in ('.otf', '.ttf'))
        if not corpus:
            raise ValueError('No input fonts')
        for font in corpus:
            for mode in MODES:
                compare(tools, mode, font, opts.iterations, opts.rounds if opts.iterations else 1,
                        bool(opts.iterations))
        print(f'{len(corpus)} additional fonts passed all five workloads')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', choices=['direct', 'llvm', 'both'], default='both')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--reference', type=Path, help='Silk font-parse-bench executable')
    group.add_argument('--build-reference', type=Path, help='path to modules/lib/fonts')
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--harfrust', type=Path, help='HarfRust root containing tests/fonts')
    parser.add_argument('--fonts', type=Path, help='additional directory of .ttf and .otf files')
    parser.add_argument('--rounds', type=int, default=3)
    parser.add_argument('--iterations', type=int, default=0, help='positive value enables timing')
    opts = parser.parse_args()
    if opts.refresh and not (opts.reference or opts.build_reference):
        parser.error('--refresh requires an original Silk reference')
    if opts.iterations < 0 or opts.rounds < 1:
        parser.error('iterations must be nonnegative and rounds positive')
    with tempfile.TemporaryDirectory(prefix='font-parse-bench-') as name:
        work = Path(name)
        tools = {}
        if opts.reference:
            tools['Original'] = opts.reference.resolve()
        elif opts.build_reference:
            tools['Original'] = build_reference(opts.build_reference, work)
        for backend in ('direct', 'llvm') if opts.backend == 'both' else (opts.backend,):
            tools[backend] = build(backend, work)
        verify(opts, work, tools)


if __name__ == '__main__':
    main()

"""Time the Silk SVG renderer against the original Silk renderer on the same files.

Both sides run a stage timer with the same protocol
(`BIN parse|render|end-to-end FILE ITERATIONS WARMUP`, one JSON line):
lib/svg/modules/bench in a modules checkout for the original Silk and
svg/render_harness/bench.silk for Silk. The workload SVG files are written once
by `svg-bench prepare` from the original workloads.json, so every engine reads
identical bytes and renders the same output size. Stage time is taken inside
the process around one whole document (no file reading, PNG encoding or
checksum), on one thread.

  silk build --manifest-path lib/svg/modules/bench/silk.toml --release   # in the modules checkout
  silk --root . --backend=direct -O3 -o build/svg-bench-direct svg/render_harness/bench.silk
  silk --root . --backend=llvm -O3 -o build/svg-bench-llvm svg/render_harness/bench.silk
  python3 svg/render_harness/bench_compare.py --fetch --callgrind

With --cli the same files are instead rendered end to end by the command-line
renderers (`BIN FILE -o OUT.png`: process start, file reading, parsing,
rendering, PNG encoding and writing), the original
build/x86_64-unknown-linux-gnu/release/svg-render-test-harness against
build/svg-render-test-harness-direct and -llvm. Each cell is then the median
over --samples processes of the child's user plus system CPU time (from
wait4), which other load on the machine disturbs much less than wall time,
and the last column compares the PNG files byte for byte, so it also
differs when only the PNG encoders differ.

Each cell is the median over --samples processes of the mean time per document;
the spread is the minimum and maximum sample. With --callgrind the table also
has instructions per document, measured as Ir(2 iterations) - Ir(1 iteration)
so that startup, setup and file reading cancel. Instruction counts do not
depend on machine load. A checksum (FNV-1a over premultiplied RGBA bytes)
equal to the original Silk's means identical pixels; a different one only means that some
pixel differs, for example by antialiasing.
"""
import argparse
import json
import os
from pathlib import Path
import re
import statistics
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
ORDER = ['iconset', 'tiger', 'largemap', 'mixedcurves', 'stylesheets', 'instances', 'paintservers',
         'compositing', 'clipping', 'masking', 'filters']


def run(binary, mode, path, iterations, warmup, timeout):
    """Returns the JSON result, or None when the engine fails on this file."""
    try:
        # The original Silk timer accepts only a path relative to its working directory.
        p = subprocess.run([binary, mode, path.name, str(iterations), str(warmup)], capture_output=True,
                           timeout=timeout, cwd=path.parent)
    except subprocess.TimeoutExpired:
        return None
    if p.returncode != 0:
        return None
    return json.loads(p.stdout)


def instructions(binary, mode, path, iterations, timeout):
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp) / 'callgrind.out'
        try:
            p = subprocess.run(['valgrind', '--tool=callgrind', f'--callgrind-out-file={out}', binary, mode, path.name,
                                str(iterations), '0'], capture_output=True, timeout=timeout, cwd=path.parent)
        except subprocess.TimeoutExpired:
            return None
        if p.returncode != 0:
            return None
        found = re.search(rb'Collected : (\d+)', p.stderr)
        return int(found[1]) if found else None


def measure(binary, mode, files, args):
    """Per-document seconds for each sample, summed over the workload's files and divided by their count."""
    samples = []
    checksums = []
    for _ in range(args.samples):
        total = 0
        checksums = []
        for path in files:
            r = run(binary, mode, path, args.iterations, args.warmup, args.timeout)
            if r is None:
                return None
            total += r['elapsed_ns'] / r['iterations']
            checksums.append(r['checksum'])
        samples.append(total / len(files) / 1e9)
    result = dict(median=statistics.median(samples), min=min(samples), max=max(samples), checksums=checksums)
    if args.callgrind:
        ir = 0
        for path in files:
            one = instructions(binary, mode, path, 1, args.timeout * 60)
            two = instructions(binary, mode, path, 2, args.timeout * 60)
            if one is None or two is None:
                ir = None
                break
            ir += two - one
        result['ir'] = None if ir is None else ir / len(files)
    return result


def cpu(binary, path, out, timeout):
    """Runs one CLI render and returns its exit code, or None on timeout."""
    if out.exists():
        out.unlink()
    child = subprocess.Popen([binary, path.name, '-o', str(out)], cwd=path.parent,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        child.wait(timeout)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
        return None
    # The caller reads the CPU time from the usage totals of waited children.
    return child.returncode


def measure_cli(binary, files, args, temp):
    """Per-document CPU seconds for each sample, plus a digest of the PNG outputs."""
    import resource
    import hashlib
    samples = []
    digest = hashlib.sha256()
    out = Path(temp) / 'out.png'
    for sample in range(args.samples):
        total = 0.0
        for path in files:
            before = resource.getrusage(resource.RUSAGE_CHILDREN)
            code = cpu(binary, path, out, args.timeout)
            after = resource.getrusage(resource.RUSAGE_CHILDREN)
            if code != 0 or not out.exists():
                return None
            total += (after.ru_utime - before.ru_utime) + (after.ru_stime - before.ru_stime)
            if sample == 0:
                digest.update(out.read_bytes())
        samples.append(total / len(files))
    return dict(median=statistics.median(samples), min=min(samples), max=max(samples), checksums=digest.hexdigest())


def ms(seconds):
    return f'{seconds * 1000:.3f}' if seconds < 0.1 else f'{seconds * 1000:.1f}'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--checkout', type=Path, default=None,
                        help='original modules checkout (default: ../modules, else /home/user/modules)')
    parser.add_argument('--original', type=Path, help='Silk svg-bench binary (default: release build below --checkout)')
    parser.add_argument('--silk', action='append', metavar='NAME=PATH',
                        help='Silk svg-bench binary, repeatable (default: direct and llvm builds in build/)')
    parser.add_argument('--cache', type=Path, default=ROOT / 'build/svg-bench-workloads')
    parser.add_argument('--fetch', action='store_true', help='download the pinned tiger asset when it is not cached')
    parser.add_argument('--mode', default='end-to-end', choices=['parse', 'render', 'end-to-end'])
    parser.add_argument('--samples', type=int, default=5)
    parser.add_argument('--iterations', type=int, default=5)
    parser.add_argument('--warmup', type=int, default=1)
    parser.add_argument('--timeout', type=float, default=120, help='seconds per process')
    parser.add_argument('--callgrind', action='store_true', help='also count instructions per document with valgrind')
    parser.add_argument('--cli', action='store_true',
                        help='time the command-line renderers end to end in CPU time instead of the stage timers')
    parser.add_argument('--original-cli', type=Path, help='original CLI (default: release build below --checkout)')
    parser.add_argument('--silk-cli', action='append', metavar='NAME=PATH',
                        help='Silk CLI, repeatable (default: direct and llvm harness builds in build/)')
    parser.add_argument('--report', type=Path, help='write all numbers as JSON')
    parser.add_argument('workloads', nargs='*', help='workload names (default: all)')
    args = parser.parse_args()
    if args.checkout is None:
        near = ROOT.parent / 'modules'
        args.checkout = near if near.is_dir() else Path('/home/user/modules')
    original = args.original or args.checkout / 'build/x86_64-unknown-linux-gnu/release/svg-bench'
    engines = [('original', original.resolve())]
    for item in args.silk or [f'silk-direct={ROOT}/build/svg-bench-direct', f'silk-llvm={ROOT}/build/svg-bench-llvm']:
        name, _, path = item.partition('=')
        engines.append((name, Path(path).resolve()))
    for name, path in engines:
        if not path.is_file():
            raise SystemExit(f'{name}: {path} is not built; see the commands in --help')
    args.cache = args.cache.resolve()
    args.cache.mkdir(parents=True, exist_ok=True)
    command = [engines[1][1], 'prepare', args.checkout / 'lib/svg/modules/bench/workloads.json', args.cache]
    listing = subprocess.run(command + (['--fetch'] if args.fetch else []), capture_output=True, text=True)
    if listing.returncode != 0:
        raise SystemExit('workload preparation failed (tiger needs --fetch and network access once)')
    files = {}
    for line in listing.stdout.splitlines():
        name, path = line.split(' ', 1)
        files.setdefault(name, []).append(Path(path))
    names = [n for n in ORDER if n in files and (not args.workloads or n in args.workloads)]
    skipped = [n for n in ORDER if n not in files]
    if skipped:
        print('skipped (not cached):', ' '.join(skipped))

    if args.cli:
        if args.callgrind:
            raise SystemExit('--callgrind measures the stage timers; leave out --cli')
        engines = [('original', (args.original_cli or args.checkout /
                             'build/x86_64-unknown-linux-gnu/release/svg-render-test-harness').resolve())]
        for item in args.silk_cli or [f'silk-direct={ROOT}/build/svg-render-test-harness-direct',
                                     f'silk-llvm={ROOT}/build/svg-render-test-harness-llvm']:
            name, _, path = item.partition('=')
            engines.append((name, Path(path).resolve()))
        for name, path in engines:
            if not path.is_file():
                raise SystemExit(f'{name}: {path} is not built')
    temp = tempfile.TemporaryDirectory()

    report = {}
    unit = 'CPU ms' if args.cli else 'ms'
    head = ['workload', 'docs'] + [f'{n} {unit} (min-max)' for n, _ in engines] + [f'{n}/original' for n, _ in engines[1:]]
    if args.callgrind:
        head += [f'{n} Mi' for n, _ in engines] + [f'{n}/original Ir' for n, _ in engines[1:]]
    head += ['png bytes' if args.cli else 'pixels']
    print('| ' + ' | '.join(head) + ' |')
    print('|' + '---|' * len(head))
    for name in names:
        if args.cli:
            row = {n: measure_cli(path, sorted(files[name]), args, temp.name) for n, path in engines}
        else:
            row = {n: measure(path, args.mode, sorted(files[name]), args) for n, path in engines}
        report[name] = row
        base = row['original']
        cells = [name, str(len(files[name]))]
        for n, _ in engines:
            r = row[n]
            cells.append('failed' if r is None else f"{ms(r['median'])} ({ms(r['min'])}-{ms(r['max'])})")
        for n, _ in engines[1:]:
            r = row[n]
            cells.append('-' if r is None or base is None else f"{r['median'] / base['median']:.2f}")
        if args.callgrind:
            for n, _ in engines:
                r = row[n]
                cells.append('-' if r is None or r['ir'] is None else f"{r['ir'] / 1e6:.1f}")
            for n, _ in engines[1:]:
                r = row[n]
                ok = r is not None and base is not None and r['ir'] and base['ir']
                cells.append(f"{r['ir'] / base['ir']:.2f}" if ok else '-')
        same = [n for n, _ in engines[1:] if row[n] is not None and base is not None and row[n]['checksums'] == base['checksums']]
        cells.append('same' if len(same) == len(engines) - 1 else 'differ')
        print('| ' + ' | '.join(cells) + ' |', flush=True)
    if args.report:
        args.report.write_text(json.dumps(report, indent=1) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())

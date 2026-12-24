#!/usr/bin/env python3
"""GPU throughput per document for Silk (both backends) and the original Silk on the GPU test inputs.

Writes the 650 inputs of svg/gpu/tests as files with a manifest, runs main.silk with the
direct and llvm backends and, with --original-lib, the original Silk counterpart in original/ built against
that original Silk lib directory, then prints lowering counts and medians and totals of the timings.

  python3 svg/gpu/bench/compare.py [--iterations N] [--out DIR] [--original-lib /path/modules/lib]

Run from the repository root with a Vulkan driver (VK_DRIVER_FILES for lavapipe). Building
the original Silk program needs ~/.silk-original/bin/silk and the Dawn archive in build/gpu (gpu/prepare.sh).
"""
import argparse, os, re, shutil, statistics, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = ROOT / 'svg' / 'fixtures'
FILES = [
    "currentcolor-inheritance.svg", "defs-never-paint.svg", "ellipse-circle-arcs.svg", "fill-rules.svg",
    "group-opacity-isolation.svg", "relative-shorthand-paths.svg", "rounded-radius-clamping.svg", "visibility-versus-display.svg",
    "stroke-caps.svg", "stroke-dash-offset.svg", "stroke-joins.svg", "viewbox-meet.svg", "viewbox-none.svg", "viewbox-slice.svg", "literal-rgba.svg",
    "gradient-bbox-and-user-units.svg", "gradient-stop-order-alpha.svg", "gradient-empty-single-degenerate.svg",
    "gradient-linear-spreads.svg", "gradient-radial-spreads.svg", "linear-template-and-cascade.svg", "stop-current-color.svg",
    "gradient-degenerate-circle-precedence.svg", "gradient-exterior-focus-cone.svg", "gradient-radial-circle-boundaries.svg", "radial-focal-radius.svg",
]
SUITES = ["clipping.pairs", "compositing.pairs", "filters.pairs", "images.pairs", "painting.pairs", "masking.pairs",
          "structure.pairs", "text.pairs", "animation.frames", "extended.frames"]


def pairs(path):
    text = path.read_text()
    for block in re.split(r'(?m)^# ', text)[1:]:
        label, rest = block.split('\n', 1)
        yield label, rest.split('\n---\n', 1)[0]


def size(source):
    root = re.search(r'<svg\b[^>]*>', source).group(0)
    def attr(name):
        m = re.search(r'\s%s\s*=\s*["\']([0-9]+)["\']' % name, root)
        return int(m.group(1))
    return attr('width'), attr('height')


def export(out):
    inputs = out / 'inputs'
    shutil.rmtree(inputs, ignore_errors=True)
    inputs.mkdir(parents=True)
    cases = [(name, (FIXTURES / 'inputs' / name).read_text(), -1.0) for name in FILES]
    for suite in SUITES:
        for label, source in pairs(FIXTURES / suite):
            time = -1.0
            if suite.endswith('.frames'):
                head, label = label.split(' ', 1)
                time = float(head)
            cases.append((suite.split('.')[0] + '/' + label, source, time))
    cases += [(label, source, -1.0) for label, source in pairs(ROOT / 'svg' / 'render_harness' / 'fixtures.pairs')]
    lines, names = [], []
    for i, (name, source, time) in enumerate(cases):
        file = inputs / ('%03d.svg' % i)
        file.write_text(source)
        w, h = size(source)
        lines.append('%s\t%d\t%d\t%s\n' % (file, w, h, repr(time)))
        names.append(name)
    (out / 'manifest.tsv').write_text(''.join(lines))
    return names


def parse(output):
    rows = {}
    for line in output.splitlines():
        parts = line.split(' ')
        if len(parts) < 7 or not parts[0].isdigit():
            continue
        reasons = ''
        if parts[6].startswith('reasons='):
            reasons = parts.pop(6)[8:]
        path = ' '.join(parts[6:]).strip('"')
        if path.startswith('['):
            path = bytes(int(v) for v in path.strip('[]').split(', ')).decode()
        rows[Path(path).name] = (int(parts[0]), parts[1] == 'true', int(parts[2]), int(parts[3]), int(parts[4]),
                                 int(parts[5]), reasons)
    return rows


def run_silk(backend, out, iterations):
    bench = ROOT / 'svg' / 'gpu' / 'bench'
    p = subprocess.run(['silk', 'run', '--backend=' + backend, '-O3', '--', str(out / 'manifest.tsv'),
                        str(ROOT / 'fonts' / 'fixtures'), str(iterations)], cwd=bench, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit('silk %s failed: %s' % (backend, p.stderr[-2000:]))
    return parse(p.stdout)


def run_original(lib, out, iterations):
    build = out / 'original'
    shutil.rmtree(build / 'src', ignore_errors=True)
    shutil.copytree(ROOT / 'svg' / 'gpu' / 'bench' / 'original' / 'src', build / 'src')
    pinned = re.search(r'silk-version = "([^"]+)"', (Path(lib).parent / 'silk.toml').read_text()).group(1)
    manifest = (ROOT / 'svg' / 'gpu' / 'bench' / 'original' / 'silk.toml.in').read_text()
    (build / 'silk.toml').write_text(manifest.replace('@LIB@', str(lib)).replace('@SILK_VERSION@', pinned))
    # Original Silk fetches Dawn itself; serve it the archive that gpu/prepare.sh downloaded.
    mirror = build / 'mirror'
    mirror.mkdir(exist_ok=True)
    pin = re.search(r'x86_64-unknown-linux-gnu\]\nurl = "(.*/)([^/"]+)"',
                    (Path(lib) / 'native/modules/gpu/webgpu/sys/silk.toml').read_text())
    archive = mirror / pin.group(2)
    if not archive.exists():
        shutil.copy(ROOT / 'build' / 'gpu' / 'dawn.tar.gz', archive)
    env = dict(os.environ, ORIGINAL_ARCHIVE_MIRROR='%s=file://%s/' % (pin.group(1), mirror))
    original = os.environ.get('ORIGINAL_SILK', os.path.expanduser('~/.silk-original/bin/silk'))
    p = subprocess.run([original, 'build', '--manifest-path', str(build / 'silk.toml'), '--release'], env=env,
                       capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit('original silk build failed: %s' % p.stdout[-3000:])
    exe = build / 'build' / 'x86_64-unknown-linux-gnu' / 'release' / 'svg-gpu-bench'
    fonts = build / 'fonts'
    shutil.rmtree(fonts, ignore_errors=True)
    fonts.mkdir()
    for font in (ROOT / 'fonts' / 'fixtures').glob('*.ttf'):
        shutil.copy(font, fonts / font.name)
    p = subprocess.run([str(exe), str(out / 'manifest.tsv'), str(fonts), str(iterations)], capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit('original silk run failed: %s' % p.stderr[-2000:])
    return parse(p.stderr)


def summary(name, rows):
    if not rows:
        return
    fallbacks = sum(r[0] for r in rows.values())
    documents = sum(1 for r in rows.values() if r[0] > 0 and not r[1])
    whole = sum(1 for r in rows.values() if r[1])
    record = [r[3] / 1e3 for r in rows.values()]
    lower = [r[4] / 1e3 for r in rows.values()]
    draw = [r[5] / 1e3 for r in rows.values()]
    print('| %s | %d | %d | %d | %d | %.0f | %.0f | %.0f | %.0f | %.0f |' % (
        name, len(rows), fallbacks, documents, whole, statistics.median(record), statistics.median(lower),
        statistics.median(draw), sum(lower) / 1e3, sum(draw) / 1e3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--iterations', type=int, default=5)
    ap.add_argument('--out', default=str(ROOT / 'build' / 'svg-gpu-bench'))
    ap.add_argument('--original-lib', help='the lib directory of an original Silk modules checkout')
    ap.add_argument('--list', action='store_true', help='print per-document rows')
    args = ap.parse_args()
    out = Path(args.out).resolve()
    names = export(out)
    results = {}
    for backend in ('direct', 'llvm'):
        results['Silk ' + backend] = run_silk(backend, out, args.iterations)
    if args.original_lib:
        results['Original'] = run_original(Path(args.original_lib).resolve(), out, args.iterations)
    print('| Renderer | Inputs | CPU ranges | Documents with ranges | Whole | Record median us | Lower median us | GPU median us | Lower total ms | GPU total ms |')
    print('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
    for name, rows in results.items():
        summary(name, rows)
    if args.list:
        for i, label in enumerate(names):
            file = '%03d.svg' % i
            cells = ['%s %s %s %d/%d' % (k, r[0], 'W' if r[1] else '-', r[4] // 1000, r[5] // 1000)
                     for k, rows in results.items() if (r := rows.get(file))]
            print(file, label, '|', ' | '.join(cells))


if __name__ == '__main__':
    main()

"""Differential check against the original Silk renderer.

Renders the same inputs with the original svg-render-test-harness (built with
the original Silk from a modules checkout) and with the Silk harness, then compares pixels.
compare.py uses references drawn by the renderer under test, so it cannot see
behaviour that is wrong in both the input and the reference. This check can.

  python3 svg/render_harness/differential.py                 # local manifests
  python3 svg/render_harness/differential.py --corpus DIR     # every DIR/**/*.svg

Results per case: same, near (channel delta <= 2), aa (edge-level
differences), diff (visible difference), size, status (exit code or PNG
presence differs). Differing image pairs and report.json go to --out. The
exit status is nonzero when any case is worse than --allow.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import time
import zlib

ROOT = Path(__file__).resolve().parents[2]
ORDER = ['same', 'near', 'aa', 'diff', 'size', 'status']


def decode(png):
    """Decode an 8-bit RGBA PNG with any row filter."""
    w, h, depth, ctype = struct.unpack_from('>IIBB', png, 16)
    assert depth == 8 and ctype == 6, (depth, ctype)
    off = 8
    stream = bytearray()
    while off < len(png):
        size, kind = struct.unpack_from('>I4s', png, off)
        if kind == b'IDAT':
            stream.extend(png[off+8:off+8+size])
        off += size + 12
    raw = zlib.decompress(stream)
    bpp = 4
    stride = w*bpp
    out = bytearray()
    prev = bytearray(stride)
    p = 0
    for _ in range(h):
        f = raw[p]
        line = bytearray(raw[p+1:p+1+stride])
        p += stride+1
        if f == 1:
            for i in range(bpp, stride):
                line[i] = (line[i]+line[i-bpp]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i]+prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                line[i] = (line[i]+(((line[i-bpp] if i >= bpp else 0)+prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i-bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i-bpp] if i >= bpp else 0
                pa, pb, pc = abs(b-c), abs(a-c), abs(a+b-2*c)
                line[i] = (line[i]+(a if pa <= pb and pa <= pc else (b if pb <= pc else c))) & 255
        out += line
        prev = line
    return w, h, bytes(out)


def render(exe, fonts, src, out, args):
    try:
        p = subprocess.run([exe, str(src), '-o', str(out), '--font-dir', fonts, *args], capture_output=True, timeout=60)
        code = p.returncode
        err = p.stderr.decode(errors='replace').strip()[-200:]
    except subprocess.TimeoutExpired:
        code, err = 'timeout', ''
    return code, (out.read_bytes() if out.exists() else None), err


def classify(pa, pb):
    wa, ha, da = decode(pa)
    wb, hb, db = decode(pb)
    if (wa, ha) != (wb, hb):
        return dict(result='size', original=[wa, ha], silk=[wb, hb])
    if da == db:
        return dict(result='same')
    worst = count = huge = total = 0
    for i in range(0, len(da), 4):
        if da[i:i+4] != db[i:i+4]:
            d = max(abs(da[i+k]-db[i+k]) for k in range(4))
            count += 1
            worst = max(worst, d)
            total += d
            if d > 64:
                huge += 1
    area = wa*ha
    # Edge-level: at most 0.2% of pixels differ strongly and the mean delta is small.
    kind = 'near' if worst <= 2 else ('aa' if huge*500 <= area and total <= area*1.5 else 'diff')
    return dict(result=kind, maxd=worst, npix=count, huge=huge, mad=round(total/area, 2), total=area)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--original', help='original harness (default: release build below --checkout)')
    parser.add_argument('--silk', default=str(ROOT / 'build/svg-render-test-harness-direct'))
    parser.add_argument('--checkout', type=Path, default=None,
                        help='original modules checkout (default: ../modules, else ../../modules for a worktree)')
    parser.add_argument('--corpus', type=Path, help='compare every SVG below this directory instead of the manifests')
    parser.add_argument('--fonts', default=str(ROOT / 'fonts/fixtures'))
    parser.add_argument('--out', type=Path, default=ROOT / 'build/svg-differential')
    parser.add_argument('--depth', type=int, default=1, help='directory levels in the summary')
    parser.add_argument('--keep', action='store_true', help='keep matching image pairs too')
    parser.add_argument('--allow', choices=ORDER[:4], default='aa')
    parser.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    parser.add_argument('--list', action='store_true', help='print every case that is not same')
    parser.add_argument('--time', action='append', default=[], help='with --corpus, also sample this SMIL time (repeatable)')
    parser.add_argument('only', nargs='*', help='suite names, or path prefixes below --corpus')
    args = parser.parse_args()
    if args.checkout is None:
        # A sibling checkout, or one beside the directory that holds worktrees.
        near = [ROOT.parent / 'modules', ROOT.parent.parent / 'modules']
        args.checkout = next((p for p in near if p.is_dir()), near[0])
    if args.original is None:
        args.original = str(args.checkout / 'build/x86_64-unknown-linux-gnu/release/svg-render-test-harness')
    args.out.mkdir(exist_ok=True, parents=True)

    jobs = []
    seen = set()
    only = set(args.only)
    if args.corpus:
        for path in sorted(args.corpus.rglob('*.svg')):
            rel = path.relative_to(args.corpus)
            if only and not any(str(rel).startswith(o) for o in only):
                continue
            jobs.append((str(rel.parent), rel.stem, path, []))
            for t in args.time:
                jobs.append((str(rel.parent), f'{rel.stem}@{t}', path, ['--time', t]))
    else:
        base = args.checkout / 'lib/svg/modules/tests/fixtures'
        for manifest in sorted(base.glob('*/manifest.json')):
            suite = manifest.parent.name
            if only and suite not in only:
                continue
            for case in json.loads(manifest.read_text())['cases']:
                extra = case.get('arguments', [])
                key = (suite, case['input'], tuple(extra))
                if key not in seen:
                    seen.add(key)
                    jobs.append((suite, case['id'], manifest.parent / case['input'], extra))
                for ref in case.get('references', []):
                    key = (suite, ref['path'], ())
                    if ref['path'].endswith('.svg') and key not in seen:
                        seen.add(key)
                        jobs.append((suite, 'ref:' + ref['path'], manifest.parent / ref['path'], []))

    def one(job):
        suite, name, src, extra = job
        key = f'{suite}__{name}'.replace('/', '_')
        a = args.out / (key + '.silk.png')
        b = args.out / (key + '.silk.png')
        a.unlink(missing_ok=True)
        b.unlink(missing_ok=True)
        t = time.time()
        ca, pa, ea = render(args.original, args.fonts, src, a, extra)
        ta = time.time()-t
        t = time.time()
        cb, pb, eb = render(args.silk, args.fonts, src, b, extra)
        tb = time.time()-t
        r = dict(suite=suite, name=name, src=str(src), args=extra, original_code=ca, silk_code=cb, original_s=round(ta, 3), silk_s=round(tb, 3))
        if ca != cb or (pa is None) != (pb is None):
            r.update(result='status', original_err=ea, silk_err=eb)
        elif pa is None:
            r['result'] = 'same'
        else:
            r.update(classify(pa, pb))
        if r['result'] in ('same', 'near') and not args.keep:
            a.unlink(missing_ok=True)
            b.unlink(missing_ok=True)
        return r

    with ThreadPoolExecutor(args.jobs) as pool:
        results = list(pool.map(one, jobs))
    (args.out / 'report.json').write_text(json.dumps(results, indent=1))

    def top(suite):
        return '/'.join(suite.split('/')[:args.depth])
    counts = Counter((top(r['suite']), r['result']) for r in results)
    for suite in sorted({top(r['suite']) for r in results}):
        print(suite, {k[1]: v for k, v in sorted(counts.items()) if k[0] == suite})
    if args.list:
        for r in results:
            if r['result'] != 'same':
                print(r['result'], r['suite'], r['name'], *(f'{k}={r[k]}' for k in ('maxd', 'huge', 'mad', 'original_code', 'silk_code', 'original', 'silk') if k in r))
    total = Counter(r['result'] for r in results)
    print('total', dict(sorted(total.items())), 'original_s', round(sum(r['original_s'] for r in results), 1), 'silk_s', round(sum(r['silk_s'] for r in results), 1))
    return 1 if any(ORDER.index(k) > ORDER.index(args.allow) for k in total) else 0


if __name__ == '__main__':
    sys.exit(main())

"""Generate independent fixtures and aggregate Silk jpeg_bench protocol 1."""
import argparse
import json
import os
from pathlib import Path
import statistics
import subprocess as sp


def fixtures(directory):
    from PIL import Image
    directory.mkdir(exist_ok=True, parents=True)
    for mode in ('L', 'RGB'):
        coeffs = [(3, 5), (7, 11), (13, 17)][:len(mode)]
        raw = bytes((x*a + y*b) % 256 for y in range(384) for x in range(512)
                    for a, b in coeffs)
        image = Image.frombytes(mode, (512, 384), raw)
        for scan in ('baseline', 'progressive'):
            path = directory / f'{mode}-{scan}.jpg'
            image.save(path, quality=90, subsampling=2 if mode == 'RGB' else 0,
                       progressive=scan == 'progressive')
            yield path


def benchmark(exe, path, args):
    rows = []
    for _ in range(args.samples):
        result = sp.check_output([exe, 'decode', path, str(args.iterations), str(args.warmup)])
        row = json.loads(result)
        if (row['protocol'] != 1 or row['iterations'] != args.iterations
                or row['warmup'] != args.warmup or row['elapsed_ns'] <= 0):
            raise ValueError(f'Bad protocol result from {exe}')
        rows.append(row)
    if len({(r['checksum'],r['width'],r['height']) for r in rows}) != 1:
        raise ValueError(f'Inconsistent decode for {path}')
    ns = statistics.median(r['elapsed_ns'] for r in rows) / args.iterations
    print(path, round(ns / 1e6, 3), 'ms', rows[0]['checksum'])
    return dict(path=str(path), median_ns=ns, samples=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backend', choices=['direct', 'llvm'])
    parser.add_argument('inputs', nargs='*', type=Path)
    parser.add_argument('--samples', type=int, default=3)
    parser.add_argument('--iterations', type=int, default=5)
    parser.add_argument('--warmup', type=int, default=1)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.samples < 1 or args.iterations < 1 or args.warmup < 0:
        parser.error('Invalid sample count, iteration count or warmup')
    root = Path(__file__).resolve().parents[2]
    out = root/'build/jpeg'
    out.mkdir(exist_ok=True, parents=True)
    exe = out/f'bench-{args.backend}'
    sp.run([os.environ.get('SILK', 'silk'), '--root', root, '--backend='+args.backend,
            '-O3', '-o', exe, root/'codec/jpeg_bench.silk'], check=True, cwd=root)
    paths = args.inputs or list(fixtures(out/'fixtures'))
    rows = [benchmark(exe, p, args) for p in paths]
    if not args.inputs:
        # The same coefficients encoded by baseline and progressive JPEG scans.
        for i in (0, 2):
            if rows[i]['samples'][0]['checksum'] != rows[i+1]['samples'][0]['checksum']:
                raise ValueError(f'Baseline and progressive mismatch in {paths[i]}')
    report = args.output or out/f'{args.backend}.json'
    report.write_text(json.dumps(dict(backend=args.backend, inputs=rows), indent=2)+'\n')


if __name__ == '__main__':
    main()

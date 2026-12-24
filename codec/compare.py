#!/usr/bin/env python3
"""Compare JPEG, PNG and display-ready (ICC) decoding with the original Silk.

Run from the silk-modules root with a sibling `modules` checkout, `silk` and
`silk` on PATH, and Pillow installed. The script generates the inputs, builds
codec/codec_bench.silk with both backends and a copy of the original Silk's jpeg_bench.silk
extended with `png` and `srgb` modes, checks that all three produce the same
pixel checksum, and prints median milliseconds per decode over seven launches
of ten decodes after two warmups, pinned to one CPU. The original Silk's bench resolves
the input relative to its working directory, so every run starts in the output
directory.

Usage: python3 codec/compare.py [--cpu N] [--out DIR]
"""
import argparse, glob, json, math, os, shutil, statistics, struct, subprocess, sys

def s15(v): return struct.pack('>i', round(v * 65536))

def icc(tags, cls, pcs):
    off = 128 + 4 + 12 * len(tags); table = b''; data = b''
    for sig, body in tags:
        while (off + len(data)) % 4: data += b'\0'
        table += sig + struct.pack('>II', off + len(data), len(body)); data += body
    hdr = bytearray(128)
    struct.pack_into('>I', hdr, 0, 128 + 4 + len(table) + len(data))
    hdr[8:12] = b'\x02\x10\0\0'; hdr[12:16] = cls; hdr[16:20] = b'RGB '; hdr[20:24] = pcs; hdr[36:40] = b'acsp'
    hdr[68:80] = s15(0.9642) + s15(1.0) + s15(0.8249)
    return bytes(hdr) + struct.pack('>I', len(tags)) + table + data

def xyz(x, y, z): return b'XYZ \0\0\0\0' + s15(x) + s15(y) + s15(z)

def matrixProfile():
    curv = b'curv\0\0\0\0' + struct.pack('>IH', 1, round(1.8 * 256)) + b'\0\0'
    return icc([(b'wtpt', xyz(0.9642, 1.0, 0.8249)), (b'rXYZ', xyz(0.6097, 0.3111, 0.0195)),
                (b'gXYZ', xyz(0.2053, 0.6257, 0.0609)), (b'bXYZ', xyz(0.1492, 0.0632, 0.7446)),
                (b'rTRC', curv), (b'gTRC', curv), (b'bTRC', curv)], b'mntr', b'XYZ ')

def lutProfile(grid=9):
    lut = b'mft1\0\0\0\0' + bytes([3, 3, grid, 0])
    lut += b''.join(s15(1.0 if i == j else 0.0) for i in range(3) for j in range(3))
    lut += bytes(i for _ in range(3) for i in range(256))
    for r in range(grid):
        for g in range(grid):
            for b in range(grid):
                R, G, B = r / (grid - 1), g / (grid - 1), b / (grid - 1)
                lut += bytes([round(255 * (0.2 * R + 0.7 * G + 0.1 * B) ** 0.9),
                              round(128 + 50 * (R - G)), round(128 + 50 * (G - B))])
    lut += bytes(i for _ in range(3) for i in range(256))
    return icc([(b'A2B0', lut), (b'wtpt', xyz(0.9642, 1.0, 0.8249))], b'scnr', b'Lab ')

def generate(out):
    from PIL import Image
    import random
    W, H = 512, 384
    for mode in ('L', 'RGB'):
        coeffs = [(3, 5), (7, 11), (13, 17)][:len(mode)]
        raw = bytes((x * a + y * b) % 256 for y in range(H) for x in range(W) for a, b in coeffs)
        im = Image.frombytes(mode, (W, H), raw)
        for scan in ('baseline', 'progressive'):
            im.save(f'{out}/{mode}-{scan}.jpg', quality=90, subsampling=2 if mode == 'RGB' else 0,
                    progressive=scan == 'progressive')
        im.save(f'{out}/{mode}.png', compress_level=6)
    raw = bytearray()
    for y in range(H):
        for x in range(W):
            raw += bytes([int(127 + 127 * math.sin(x / 23.0)), int(127 + 127 * math.cos(y / 17.0)),
                          (x * y) // 768 % 256, (x + y) % 256])
    rgba = Image.frombytes('RGBA', (W, H), bytes(raw))
    rgba.save(f'{out}/RGBA.png', compress_level=6)
    rgba.convert('P', palette=Image.ADAPTIVE).save(f'{out}/palette.png')
    Image.frombytes('I;16', (W, H), bytes((x * y) % 256 for y in range(H) for x in range(W * 2))).save(f'{out}/gray16.png')
    random.seed(3)
    noisy = bytes((random.randrange(64) + (x // 4) * 3 + (y // 4) * 5) % 256 for y in range(H) for x in range(W * 3))
    Image.frombytes('RGB', (W, H), noisy).save(f'{out}/noisy.png', compress_level=9)
    for name, prof in (('icc', matrixProfile()), ('lut', lutProfile())):
        rgba.convert('RGB').save(f'{out}/photo-{name}.jpg', quality=90, icc_profile=prof)
        rgba.save(f'{out}/photo-{name}.png', icc_profile=prof)

def originalBench(modules, out):
    src = os.path.join(modules, 'lib/graphics/modules/codec')
    work = os.path.join(out, 'original-codec')
    shutil.rmtree(work, ignore_errors=True); shutil.copytree(src, work)
    path = os.path.join(work, 'src/jpeg_bench.silk'); s = open(path).read()
    for a, b in (
        ("import jpeg_header { JpegError }", "import jpeg_header { JpegError }\nimport png { PngError }\nimport png\nimport decode"),
        ("effect fn iteration(data: &[u8]) -> Measurement\n  ! JpegError | ImageError | OutOfMemoryError",
         "effect fn iteration(data: &[u8], kind: u32) -> Measurement\n  ! JpegError | PngError | ImageError | OutOfMemoryError"),
        ("  let image = run jpeg.decode(data)\n",
         "  let image = if kind == 0 { run jpeg.decode(data) } else if kind == 1 { run png.decode(data) } else { run decode.decodeSrgb(data) }\n"),
        ("WriterError | JpegError | ImageError\n", "WriterError | JpegError | PngError | ImageError\n"),
        ('  if mode != "decode" {\n    return 2\n  }',
         '  let kind: u32 = if mode == "decode" || mode == "jpeg" { 0 } else if mode == "png" { 1 } else if mode == "srgb" { 2 } else { 3 }\n  if kind == 3 {\n    return 2\n  }'),
        ("run iteration(data)", "run iteration(data, kind)")):
        if a not in s: sys.exit('Silk jpeg_bench.silk changed; update compare.py')
        s = s.replace(a, b)
    open(path, 'w').write(s)
    exe = shutil.which('silkc') or next(iter(glob.glob(os.path.expanduser('~/.silk-original/toolchains/*/bin/silkc'))), None)
    subprocess.run([exe, 'build', 'src/jpeg_bench.silk', '--optimization', 'speed', '--backend', 'llvm',
                    '-o', os.path.join(out, 'original')], cwd=work, check=True)

def main():
    p = argparse.ArgumentParser(); p.add_argument('--cpu', default='3'); p.add_argument('--out', default='build/codec-compare')
    p.add_argument('--modules', default='../modules'); a = p.parse_args()
    out = os.path.abspath(a.out); os.makedirs(out, exist_ok=True)
    generate(out); originalBench(os.path.abspath(a.modules), out)
    for b in ('llvm', 'direct'):
        subprocess.run(['silk', '--root', os.getcwd(), f'--backend={b}', '-O3', '-o', f'{out}/{b}', 'codec/codec_bench.silk'], check=True)
    cases = [(f, 'jpeg') for f in ('L-baseline.jpg', 'L-progressive.jpg', 'RGB-baseline.jpg', 'RGB-progressive.jpg', 'photo-icc.jpg')]
    cases += [(f, 'png') for f in ('L.png', 'RGB.png', 'RGBA.png', 'gray16.png', 'palette.png', 'noisy.png', 'photo-icc.png')]
    cases += [(f, 'srgb') for f in ('photo-icc.jpg', 'photo-icc.png', 'photo-lut.jpg', 'photo-lut.png')]
    failed = False
    print('| Input | Mode | Original Original LLVM | Silk LLVM -O3 | Silk direct -O3 |\n|---|---|---:|---:|---:|')
    for f, m in cases:
        times = {k: [] for k in ('original', 'llvm', 'direct')}; sums = set()
        for _ in range(7):
            for k in times:
                r = json.loads(subprocess.run(['taskset', '-c', a.cpu, f'{out}/{k}', m, f, '10', '2'], cwd=out,
                                              capture_output=True, text=True, check=True).stdout)
                times[k].append(r['elapsed_ns'] / 1e7); sums.add(r['checksum'])
        if len(sums) != 1: failed = True
        print(f'| {f} | {m} | ' + ' | '.join('%.3f' % statistics.median(times[k]) for k in times) + ' |' + ('' if len(sums) == 1 else ' checksum mismatch'))
    return 1 if failed else 0

if __name__ == '__main__': sys.exit(main())

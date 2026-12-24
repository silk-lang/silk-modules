"""Compare the CLI's actual PNG output against the original local SVG manifests."""

import argparse
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

ROOT = Path(__file__).resolve().parents[2]


def pixels(png):
    # The Silk encoder produces 8-bit RGBA with filter zero.
    width, height = struct.unpack_from('>II', png, 16)
    assert png[:8] == b'\x89PNG\r\n\x1a\n' and png[24:29] == b'\x08\x06\0\0\0'
    offset = 8
    stream = bytearray()
    while offset < len(png):
        size, kind = struct.unpack_from('>I4s', png, offset)
        if kind == b'IDAT':
            stream.extend(png[offset+8:offset+8+size])
        offset += size + 12
    raw = zlib.decompress(stream)
    stride = width*4+1
    assert len(raw) == height*stride and not any(raw[::stride])
    return width, height, b''.join(raw[i+1:i+stride] for i in range(0, len(raw), stride))


def compare(left, right, tolerance):
    if left == right:
        return True
    allowance = tolerance.get('antialias_channel', 0)
    w, h, a = pixels(left)
    x, y, b = pixels(right)
    if (w, h) != (x, y):
        return False
    for i in range(0, len(a), 4):
        if a[i:i+4] == b[i:i+4]:
            continue
        if a[i+3] in (0, 255) or b[i+3] in (0, 255):
            return False
        if max(abs(a[i+k]-b[i+k]) for k in range(4)) > allowance:
            return False
    return True


def run(runner, source, output, arguments):
    output.unlink(missing_ok=True)
    command = [runner, source, '-o', output, '--font-dir', ROOT / 'fonts/fixtures', *arguments]
    process = subprocess.run(command, capture_output=True, timeout=30)
    return process.returncode, output.read_bytes() if output.exists() else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('runner', type=Path)
    parser.add_argument('--checkout', type=Path, default=ROOT.parent / 'modules')
    parser.add_argument('--report', type=Path)
    parser.add_argument('--suite', action='append')
    args = parser.parse_args()
    base = args.checkout / 'lib/svg/modules/tests/fixtures'
    results = []
    failures = 0
    with tempfile.TemporaryDirectory() as temp:
        output = Path(temp) / 'frame.png'
        for manifest in sorted(base.glob('*/manifest.json')):
            folder = manifest.parent
            if args.suite and folder.name not in args.suite:
                continue
            cases = json.loads(manifest.read_text())['cases']
            count = 0
            for case in cases:
                code, actual = run(args.runner, folder / case['input'], output, case.get('arguments', []))
                result = 'pass'
                if code != case.get('exit_code', 0) or (actual is not None) != case.get('output_present', True):
                    result = f'unexpected status {code} or PNG presence'
                elif actual is not None:
                    assert len(case['references']) == 1 and case['references'][0]['relation'] == '=='
                    ref = case['references'][0]['path']
                    if ref.endswith('.png'):
                        status, expected = 0, (folder / ref).read_bytes()
                    else:
                        status, expected = run(args.runner, folder / ref, output, [])
                    if status or expected is None:
                        result = f'reference failed with status {status}'
                    elif not compare(actual, expected, case['tolerance']):
                        result = 'PNG mismatch'
                results.append(dict(suite=folder.name, id=case['id'], result=result))
                if result == 'pass':
                    count += 1
                else:
                    failures += 1
                    print('FAIL', folder.name, case['id'], result)
            print(folder.name, f'{count}/{len(cases)}', flush=True)
    if not results:
        raise SystemExit('No SVG manifest cases selected')
    if args.report:
        args.report.write_text(json.dumps(results, indent=1) + '\n')
    print(f'{len(results)-failures}/{len(results)} cases passed')
    return int(failures != 0)


if __name__ == '__main__':
    raise SystemExit(main())

"""Check GPU live frame copies end to end: a retained Silk UI app in a native window
(X11 under Xvfb, WebGPU through Dawn) answers inspector screenshots with frames read
back from the GPU.

For each backend the check builds `loom-native-inspect`, serves it on a socket and asks
over `ui-inspect-cli`:

* `screenshot` replies with `"source":"gpu"`, and its pixels show the app's colors;
* the same screenshot from a run with `--cpu-shots` (CPU pixels, no `source`) matches the
  GPU copy within a small tolerance;
* `performance` reports a non-zero `gpuMs` and `windowMs`.

Needs the bridge library (`python3 window/bridge/check.py linux`), the Dawn runtime
(`silk task graphics prepare`), xvfb-run and a Vulkan driver such as lavapipe. Without any
of these the check prints why and exits 0.
"""
import base64
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zlib

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SILK = shutil.which(os.environ.get('SILK', 'silk')) or 'silk'
NATIVE = ROOT / 'build' / 'window' / 'native'
DAWN = ROOT / 'build' / 'gpu' / 'libsilk_dawn.so'
LAVAPIPE = Path('/usr/share/vulkan/icd.d/lvp_icd.json')
CLI = ROOT / '.silk-cache' / 'out' / 'ui-inspect-cli'
# Most a channel may differ between the CPU pixels and the GPU copy.
TOLERANCE = 2


def skip(reason):
    print('skipped:', reason)
    sys.exit(0)


def environment():
    env = dict(os.environ)
    if not (env.get('VK_DRIVER_FILES') or env.get('VK_ICD_FILENAMES')):
        if not LAVAPIPE.exists():
            skip('no Vulkan driver: set VK_DRIVER_FILES or install lavapipe')
        env['VK_DRIVER_FILES'] = env['VK_ICD_FILENAMES'] = str(LAVAPIPE)
    for name in ('VK_DRIVER_FILES', 'VK_ICD_FILENAMES'):
        if env.get(name) and not all(Path(p).exists() for p in env[name].split(':')):
            skip(f'{name} names a driver that does not exist')
    env['LD_LIBRARY_PATH'] = str(NATIVE) + ':' + env.get('LD_LIBRARY_PATH', '')
    return env


def pixels(png):
    """RGBA rows of an 8-bit RGBA PNG."""
    assert png[:8] == b'\x89PNG\r\n\x1a\n'
    width, height, depth, kind = struct.unpack_from('>IIBB', png, 16)
    assert depth == 8 and kind == 6, (depth, kind)
    data = b''
    at = 8
    while at < len(png):
        size = struct.unpack_from('>I', png, at)[0]
        if png[at + 4:at + 8] == b'IDAT':
            data += png[at + 8:at + 8 + size]
        at += size + 12
    raw = zlib.decompress(data)
    stride = width * 4
    rows = []
    prior = bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        kind = raw[start]
        line = bytearray(raw[start + 1:start + 1 + stride])
        for x in range(stride):
            a = line[x - 4] if x >= 4 else 0
            b = prior[x]
            c = prior[x - 4] if x >= 4 else 0
            if kind == 1:
                line[x] = (line[x] + a) & 255
            elif kind == 2:
                line[x] = (line[x] + b) & 255
            elif kind == 3:
                line[x] = (line[x] + (a + b) // 2) & 255
            elif kind == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(bytes(line))
        prior = line
    return width, height, rows


def at(image, x, y):
    return tuple(image[2][y][x * 4:x * 4 + 4])


def near(a, b):
    return all(abs(p - q) <= TOLERANCE for p, q in zip(a, b))


def serve(exe, env, work, cpu):
    """Run the app, take a screenshot and the performance reply, then end it."""
    path = Path(work) / ('cpu.sock' if cpu else 'gpu.sock')
    args = ['xvfb-run', '-a', '-s', '-screen 0 640x480x24', exe, '--until-unlinked']
    if cpu:
        args.append('--cpu-shots')
    app = subprocess.Popen(args, env=dict(env, SILK_UI_INSPECT=str(path)), cwd=HERE,
                           stderr=subprocess.PIPE, text=True)

    def raw(**request):
        out = subprocess.check_output([CLI, '--connect', path, 'raw', json.dumps(request)], timeout=30, text=True)
        reply = json.loads(out)
        assert reply['ok'], reply
        return reply

    try:
        until = time.monotonic() + 30
        while not path.exists():
            assert app.poll() is None and time.monotonic() < until, 'the app did not start serving'
            time.sleep(.02)
        # Wait for the first frame, so the startup times are in.
        while not raw(cmd='performance').get('startup'):
            assert time.monotonic() < until, 'no frame drawn'
            time.sleep(.02)
        shot = raw(cmd='screenshot', highlight=False)
        performance = raw(cmd='performance')
    finally:
        path.unlink(missing_ok=True)
        try:
            _, errors = app.communicate(timeout=30)
        except subprocess.TimeoutExpired:
            app.kill()
            app.communicate()
            raise
    assert app.returncode == 0, (app.returncode, errors)
    assert 'presentation failed' not in errors, errors
    return shot, performance


def check(backend, env, work):
    subprocess.run([SILK, 'build', '--target', 'loom-native-inspect', '--backend=' + backend, '-O2'],
                   cwd=HERE, check=True)
    exe = HERE / '.silk-cache' / 'out' / 'loom-native-inspect'
    shot, performance = serve(exe, env, work, cpu=False)
    assert shot.get('source') == 'gpu', {k: v for k, v in shot.items() if k != 'png'}
    gpu = pixels(base64.b64decode(shot['png']))
    assert gpu[:2] == (360, 240), gpu[:2]
    # The page, the primary button, a plain button and the panel.
    for x, y, color in ((5, 5, (0xf3, 0xf4, 0xf6, 255)), (50, 27, (0x25, 0x63, 0xeb, 255)),
                        (140, 27, (0xe5, 0xe7, 0xeb, 255)), (180, 120, (0xfd, 0xe6, 0x8a, 255))):
        assert near(at(gpu, x, y), color), (x, y, at(gpu, x, y), color)
    startup = performance['startup']
    assert startup['gpuMs'] > 0 and startup['windowMs'] > 0, performance
    assert startup['firstFrameMs'] >= startup['gpuMs'], performance

    shot, _ = serve(exe, env, work, cpu=True)
    assert 'source' not in shot, {k: v for k, v in shot.items() if k != 'png'}
    cpu = pixels(base64.b64decode(shot['png']))
    assert cpu[:2] == gpu[:2]
    worst = 0
    for y in range(gpu[1]):
        a, b = gpu[2][y], cpu[2][y]
        if a != b:
            worst = max(worst, max(abs(p - q) for p, q in zip(a, b)))
    assert worst <= TOLERANCE, f'the GPU copy differs from the CPU frame by up to {worst}'
    print(f'GPU live frames passed {backend}: gpuMs={startup["gpuMs"]} '
          f'windowMs={startup["windowMs"]} largest channel difference {worst}')


def main():
    for need, how in ((NATIVE / 'libsilkwindow.so', 'python3 window/bridge/check.py linux'),
                      (DAWN, 'silk task graphics prepare')):
        if not need.exists():
            skip(f'missing {need}; run `{how}`')
    if not shutil.which('xvfb-run'):
        skip('xvfb-run is not installed')
    env = environment()
    subprocess.run([SILK, 'build', '--target', 'ui-inspect-cli', '--backend=direct', '-O2'], cwd=ROOT, check=True)
    backends = sys.argv[1:] or ['direct', 'llvm']
    with tempfile.TemporaryDirectory() as work:
        for backend in backends:
            check(backend, env, work)


if __name__ == '__main__':
    main()

"""Run Silk desktop tests on a private TCP-disabled 24-bit Xvfb display."""
import argparse
import os
from pathlib import Path
import secrets
import struct
import subprocess as sp
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SILK = os.environ.get("SILK", "silk")


def run_display(backend, demos, ui=False):
    with tempfile.TemporaryDirectory() as work:
        tmp = Path(work)
        # Xauthority FamilyWild for this private display, selected by -displayfd.
        auth = tmp / 'Xauthority'
        auth.write_bytes(struct.pack('>HHHH', 65535, 0, 0, 18)
                         + b'MIT-MAGIC-COOKIE-1' + b'\x00\x10' + secrets.token_bytes(16))
        server = sp.Popen([os.environ.get('XVFB', 'Xvfb'), '-displayfd', '1',
                           '-screen', '0', '1024x768x24', '-noreset', '-nolisten', 'tcp',
                           '-auth', auth], stdout=sp.PIPE, text=True)
        try:
            display = server.stdout.readline().strip()
            if not display.isdigit():
                raise RuntimeError("Xvfb failed to open the test display")
            env = dict(os.environ, DISPLAY=':'+display, XAUTHORITY=str(auth),
                       SILK_GPU_X11='1', SILK_GFX_DEMO_SMOKE='1')
            def run(*cmd, cwd=ROOT, timeout=180):
                sp.run(cmd, check=True, env=env, cwd=cwd, timeout=timeout)
            flag = '--backend='+backend
            if ui:
                run('sh', 'check.sh', backend, cwd=ROOT/'silkui/demo', timeout=1200)
                return
            if demos:
                for mode in ('hybrid', 'fullscreen', 'viewer', 'spatial', 'poster'):
                    run(SILK, 'run', flag, '-O3', '--', mode, cwd=ROOT/'gfx/loom/demo')
                return
            out = ROOT / 'build/gpu'
            out.mkdir(exist_ok=True, parents=True)
            run(os.environ.get('CC','cc'), '-std=c11', '-O2', '-c', 'gpu/task_x11/capture.c',
                '-o', tmp/'capture.o')
            run(os.environ.get('AR','ar'), 'rcs', out/'libtask_x11.a', tmp/'capture.o')
            run(SILK,'run',flag,'-O3',cwd=ROOT/'gpu/task_x11')
            run(SILK,flag,'-O2','-o',tmp/'x11_tests','window/x11_tests.silk')
            run(tmp/'x11_tests')
            run(SILK,'run',flag,'-O3',cwd=ROOT/'gpu')
        finally:
            server.terminate()
            server.wait()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backend', choices=['direct','llvm'])
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--demos', action='store_true')
    group.add_argument('--ui', action='store_true')
    args = parser.parse_args()
    run_display(args.backend, args.demos, args.ui)

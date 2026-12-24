"""Build the Silk UI native host smoke and run it on X11 (Xvfb) and Wayland (headless Weston).

Needs the bridge library (`python3 window/bridge/check.py linux`), the Dawn runtime
(`silk task graphics prepare`) and a Vulkan driver such as lavapipe (set VK_DRIVER_FILES).
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / 'window' / 'bridge'))
from check import wayland_display, x11_display  # noqa: E402

SILK = shutil.which(os.environ.get('SILK', 'silk')) or 'silk'
NATIVE = ROOT / 'build' / 'window' / 'native'


def main():
    for need in (NATIVE / 'libsilkwindow.so', ROOT / 'build' / 'gpu' / 'libsilk_dawn.so'):
        if not need.exists():
            sys.exit(f'missing {need}; see the docstring of {__file__}')
    for backend in ('direct', 'llvm'):
        subprocess.run([SILK, 'build', '--target', 'native-host-smoke', '--backend=' + backend, '-O2'],
                       cwd=HERE, check=True)
        # The kiosk shell fills its output, so make it at least as large as the main window.
        for name, display in (('X11', x11_display), ('Wayland', lambda: wayland_display(400, 300))):
            with display() as env:
                env['LD_LIBRARY_PATH'] = str(NATIVE) + ':' + os.environ.get('LD_LIBRARY_PATH', '')
                subprocess.run([HERE / '.silk-cache/out/native-host-smoke'], env=env, cwd=HERE,
                               check=True, timeout=60)
            print(name, 'native host smoke passed', backend)


if __name__ == '__main__':
    main()

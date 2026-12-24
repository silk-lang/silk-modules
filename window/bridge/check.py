"""Build and exercise platform-window from source. Run from a checkout with Vel on PATH."""
import argparse
from contextlib import contextmanager
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
NATIVE = HERE / 'native'
OUT = HERE.parents[1] / 'build' / 'window'
VEL = shutil.which(os.environ.get('VEL', 'vel')) or 'vel'


def run(*cmd, **kwargs):
    subprocess.run(cmd, check=True, **kwargs)


@contextmanager
def wayland_display(width=400, height=300):
    # Keep both the compositor and its clients off the desktop's socket.
    with tempfile.TemporaryDirectory(prefix='vel-wl-') as runtime:
        env = dict(os.environ, XDG_RUNTIME_DIR=runtime, WAYLAND_DISPLAY='test-west',
                   SILK_WINDOW_BACKEND='wayland')
        env.pop('DISPLAY', None)
        env.pop('WAYLAND_SOCKET', None)
        # Match the smoke window's requested width in the fullscreen kiosk shell.
        server = subprocess.Popen([os.environ.get('WESTON','weston'), '-B', 'headless',
            '-S', env['WAYLAND_DISPLAY'], '-i', '0', '--no-config', f'--width={width}',
            f'--height={height}', '--shell=kiosk-shell.so'], env=env)
        try:
            socket = Path(runtime) / env['WAYLAND_DISPLAY']
            deadline = time.monotonic() + 10
            while not socket.is_socket():
                if server.poll() is not None or time.monotonic() >= deadline:
                    raise RuntimeError('Weston failed to open the Wayland display')
                time.sleep(0.02)
            yield env
        finally:
            server.terminate()
            server.wait(timeout=10)


@contextmanager
def x11_display():
    # Never overwrite the interactive desktop's clipboard in automated checks.
    xvfb = subprocess.Popen([os.environ.get('XVFB','Xvfb'),'-displayfd','1','-screen','0',
                             '1024x768x24','-noreset','-nolisten','tcp'],stdout=subprocess.PIPE,text=True)
    try:
        display = xvfb.stdout.readline().strip()
        if not display.isdigit():
            raise RuntimeError('Xvfb failed to open a display')
        yield dict(os.environ, DISPLAY=':'+display, SILK_WINDOW_BACKEND='x11')
    finally:
        xvfb.terminate()
        xvfb.wait()


def linux(demo, wayland, portal):
    cc = shlex.split(os.environ.get('CC','cc'))
    flags = shlex.split(os.environ.get('CFLAGS',''))
    libs = shlex.split(os.environ.get('WINDOW_LIBS','-lX11 -lxkbcommon -lwayland-client -lwayland-cursor'))
    source = NATIVE / 'linux'
    run(*cc,'-std=c11','-O2','-fPIC','-shared',*flags,'-I',source/'protocols',
        NATIVE/'common/core.c',*sorted(source.glob('*.c')),*sorted((source/'protocols').glob('*.c')),
        *libs,'-lm','-o',OUT/'native/libvelwindow.so')
    with wayland_display() if wayland else x11_display() as env:
        env.update(VEL_WINDOW_SMOKE='1',
                   LD_LIBRARY_PATH=str(OUT/'native')+':'+os.environ.get('LD_LIBRARY_PATH',''))
        smoke = [OUT/'smoke']
        if portal:
            env.pop('SILK_WINDOW_DIALOG',None)
            smoke = ['dbus-run-session','--',sys.executable,HERE/'fake_portal.py',*smoke]
        else:
            env['SILK_WINDOW_DIALOG'] = 'printf "/tmp/%s-%s.svg" "$1" "$2"'
        for backend in ('direct','llvm'):
            obj = OUT / ('smoke-'+backend+'.o')
            run(VEL,'--backend='+backend,'-c','-O2','-o',obj,HERE/'smoke.vel')
            run(*cc,obj,'-L',OUT/'native','-lvelwindow','-o',OUT/'smoke')
            run(*smoke,env=env,timeout=20)
            run(VEL,'build','--target','typed-tests','--backend='+backend,'-O2','--cfg','allocChecks',cwd=HERE)
            run(*smoke[:-1],HERE/'.vel-cache/out/typed-tests',env=env,cwd=HERE,timeout=20)
            if demo:
                run(VEL,'build','--target','platform_window','--backend='+backend,'-O2',cwd=HERE)
                if wayland:
                    # Kiosk windows may not grow beyond the configured output.
                    # The GPU demo starts at 800x600 and resizes to 640x480.
                    with wayland_display(800, 600) as window:
                        window.update(VEL_WINDOW_SMOKE='1', LD_LIBRARY_PATH=env['LD_LIBRARY_PATH'])
                        run(HERE/'.vel-cache/out/platform_window',env=window,cwd=HERE,timeout=20)
                else:
                    run(HERE/'.vel-cache/out/platform_window',env=env,cwd=HERE,timeout=20)
            print('Wayland smoke passed' if wayland else ('X11 portal smoke passed' if portal else 'X11 smoke passed'),backend)


def windows():
    # The Vel MSVC object references this CRT marker. The MinGW CRT lacks it.
    marker = OUT / 'fltused.c'
    marker.write_text('int _fltused = 0x9875;\n')
    obj = OUT / 'smoke.obj'
    run(VEL,'--backend=llvm','--target','x86_64-pc-windows-msvc','-O2','-c','-o',obj,HERE/'smoke.vel')
    run(os.environ.get('ZIG','zig'),'cc','-target','x86_64-windows-gnu','-O2',marker,
        NATIVE/'common/core.c',NATIVE/'windows/bridge.c',obj,
        '-luser32','-lgdi32','-limm32','-ldwmapi','-lshell32','-lcomdlg32','-lole32',
        '-luxtheme','-luuid','-ladvapi32','-o',OUT/'smoke.exe')
    print('Win32 executable linked. Run build/window/smoke.exe on Windows.')


def macos(hardware):
    for cpu in ('aarch64','x86_64'):
        run(VEL,'--backend=llvm','--target',cpu+'-apple-darwin','-c','-O2',
            '-o',OUT/(cpu+'.o'),HERE/'appkit.vel')
    print('AppKit Vel smoke cross-compiled for Intel and Apple Silicon')
    if hardware:
        run(VEL,'--backend=llvm','--no-cache','-O2','-c','-o',OUT/'host.o',HERE/'appkit.vel')
        run('xcrun','clang','-fobjc-arc','-fblocks','-O2','-mmacosx-version-min=14.0',
            NATIVE/'macos/bridge.m',HERE/'ax_test.m',*sorted((OUT/'host.o.units').glob('*.o')),
            '-framework','Cocoa','-framework','QuartzCore','-framework','IOSurface',
            '-framework','CoreFoundation','-framework','CoreGraphics',
            '-framework','UniformTypeIdentifiers','-framework','Carbon',
            '-framework','UserNotifications','-o',OUT/'appkit')
        run(OUT/'appkit',timeout=30)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('target',choices=('linux','demo','wayland','wayland-demo','portal','windows','apple-objects','appkit'))
    args = parser.parse_args()
    (OUT/'native').mkdir(parents=True,exist_ok=True)
    if args.target in ('linux','demo','wayland','wayland-demo','portal'):
        linux(args.target in ('demo','wayland-demo'), args.target in ('wayland','wayland-demo'), args.target == 'portal')
    elif args.target == 'windows':
        windows()
    else:
        macos(args.target == 'appkit')

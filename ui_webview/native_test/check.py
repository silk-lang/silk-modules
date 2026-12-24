#!/usr/bin/env python3
"""Checks the WKWebView backend (ui_webview/bridge.silk over native/macos/bridge.m).

  python3 ui_webview/native_test/check.py             # any host: compile for arm64 and x86_64 macOS
  python3 ui_webview/native_test/check.py --hardware  # macOS 14+: link and run the window smoke

The hardware run opens a window with a WKWebView, loads a data: page, places and resizes the view,
evaluates scripts, takes an agent snapshot, clicks and fills through synthesized input and takes a
screenshot. It needs a logged-in desktop session and Xcode command line tools.
"""
import argparse, os, pathlib, subprocess

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SILK = os.environ.get('SILK', 'silk')
WINDOW = ROOT/'window/bridge/native/macos/bridge.m'
WEBVIEW = HERE.parent/'native/macos/bridge.m'


def run(*cmd, **kwargs):
    print('+', ' '.join(map(str, cmd)), flush=True)
    subprocess.run(list(map(str, cmd)), check=True, cwd=kwargs.pop('cwd', HERE), **kwargs)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--hardware', action='store_true')
    args = parser.parse_args()
    for target in ('macos', 'macos-intel'):
        run(SILK, 'build', '--target', target, '-O2')
    print('Native web view smoke cross-compiled for Apple Silicon and Intel')
    if not args.hardware:
        print('WebKit, linker and window checks skipped. Use --hardware on macOS.')
        return
    build = ROOT/'build/ui_webview'
    build.mkdir(parents=True, exist_ok=True)
    objects = []
    for name, source in (('window', WINDOW), ('webview', WEBVIEW)):
        out = build/(name + '.o')
        run('xcrun', 'clang', '-c', '-fobjc-arc', '-fblocks', '-O2', '-mmacosx-version-min=14.0',
            source, '-o', out)
        objects.append(out)
    run('xcrun', 'ar', 'rcs', build/'libwebview_native.a', *objects)
    run(SILK, 'build', '--target', 'smoke', '--backend=llvm', '-O2')
    # Once with AppKit on its own stack and once on the caller's, as upstream CI does.
    for fiber in ('1', '0'):
        run(HERE/'.silk-cache/out/smoke', timeout=180, env={**os.environ, 'SILK_WINDOW_FIBER': fiber})


if __name__ == '__main__':
    main()

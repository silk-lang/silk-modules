#!/usr/bin/env python3
"""Sends pointer input to the X server with XTest, one command per line.
Use `find TITLE`, `move X Y` (window pixels) or `click`. It answers `ok` after the server has the events, so
the caller can time input to pixels without a new process per click (xdotool's own click
takes about 100 ms)."""
import ctypes
import sys

x11 = ctypes.CDLL("libX11.so.6")
xtst = ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]

display = x11.XOpenDisplay(None)
if not display:
    sys.exit("xinput.py: cannot open the display")
# The benchmark runs on a private Xvfb display with no window manager.
from ctypes import c_int, c_ulong, c_uint, c_void_p, c_char_p, byref, POINTER
x11.XDefaultRootWindow.argtypes = [c_void_p]
x11.XDefaultRootWindow.restype = c_ulong
x11.XQueryTree.argtypes = [c_void_p, c_ulong, POINTER(c_ulong), POINTER(c_ulong),
                           POINTER(POINTER(c_ulong)), POINTER(c_uint)]
x11.XInternAtom.argtypes = [c_void_p, c_char_p, c_int]
x11.XInternAtom.restype = c_ulong
x11.XGetWindowProperty.argtypes = [c_void_p, c_ulong, c_ulong, ctypes.c_long, ctypes.c_long,
                                   c_int, c_ulong, POINTER(c_ulong), POINTER(c_int),
                                   POINTER(c_ulong), POINTER(c_ulong), POINTER(c_char_p)]
x11.XTranslateCoordinates.argtypes = [c_void_p, c_ulong, c_ulong, c_int, c_int,
                                      POINTER(c_int), POINTER(c_int), POINTER(c_ulong)]
x11.XFree.argtypes = [c_void_p]

def matches(window, title):
    for prop in (b"_NET_WM_NAME", b"WM_NAME"):
        atom = x11.XInternAtom(display, prop, 1)
        if not atom:
            continue
        name = c_char_p()
        kind, fmt, count, rest = c_ulong(), c_int(), c_ulong(), c_ulong()
        x11.XGetWindowProperty(display, window, atom, 0, 256, 0, 0, byref(kind),
                               byref(fmt), byref(count), byref(rest), byref(name))
        if name:
            match = fmt.value == 8 and name.value == title.encode()
            x11.XFree(name)
            if match:
                return True
    return False

def find(title):
    root = x11.XDefaultRootWindow(display)
    ids, count = POINTER(c_ulong)(), c_uint()
    if not x11.XQueryTree(display, root, byref(c_ulong()), byref(c_ulong()), byref(ids), byref(count)):
        return None
    try:
        for i in reversed(range(count.value)):
            if matches(ids[i], title):
                x, y = c_int(), c_int()
                if x11.XTranslateCoordinates(display, ids[i], root, 0, 0, byref(x), byref(y), byref(c_ulong())):
                    return x.value, y.value
    finally:
        if ids:
            x11.XFree(ids)
    return None

origin = (0, 0)
for line in sys.stdin:
    parts = line.split()
    if not parts:
        continue
    if parts[0] == "find":
        origin = find(line[5:].strip())
        print("ok" if origin else "missing", flush=True)
        continue
    if parts[0] == "move":
        xtst.XTestFakeMotionEvent(display, -1, origin[0] + int(parts[1]), origin[1] + int(parts[2]), 0)
    elif parts[0] == "click":
        xtst.XTestFakeButtonEvent(display, 1, 1, 0)
        xtst.XTestFakeButtonEvent(display, 1, 0, 0)
    x11.XSync(display, 0)
    sys.stdout.write("ok\n")
    sys.stdout.flush()

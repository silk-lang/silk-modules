# Native and browser window bridge

The optional `platform_window_bridge` package shares the existing
[window event and menu types](../README.md). Its native source and browser
host come from `modules/lib/native/modules/platform/window`, revision
`f87d6157f4d38a09894a14c2003acfd984765eb7`. The bridge implementation is
included as source, along with the Wayland protocol files and key tables.
`python3 window/bridge/generate.py` regenerates [raw.vel](raw.vel) and
the browser import list from the two C headers.

Use `BridgePlatform.start(alloc)` once per process on the main thread.
Call `openWindow` with a `window.WindowOptions`. Each ID remains valid
until `closeWindow`. `nextEvent(timeout)` polls at zero, waits indefinitely
for a negative timeout, or waits up to the supplied seconds. It decodes
all 34 event variants and copies text and path payloads before the next
poll. Retain the allocator for their lifetimes. Frame requests coalesce.
Release all GPU surfaces before closing the windows they reference.

[lib.vel](lib.vel) provides typed window, surface, IME, menu, rich clipboard
and desktop APIs. The unsafe `raw` module exposes 59 cross-platform and
72 Apple bridge functions, including native dialogs and the Darwin
Core Animation/IOSurface transaction API. Raw reads follow the lifetime
and two-call rules in [bridge.h](native/bridge.h) and
[macos/bridge.h](native/macos/bridge.h). Keep native callbacks and
operations on the owning thread, except for wake calls.

## Linux

Run from the repository root with Vel, Python 3, a C compiler, Xvfb and
the development packages for X11, libxkbcommon and Wayland.

```sh
python3 window/bridge/check.py linux
python3 window/bridge/check.py wayland
python3 window/bridge/check.py portal
python3 window/bridge/check.py demo
```

The Linux smoke runs on an isolated Xvfb display with a deterministic
dialog command. It covers frame pacing, resize, typed text, IME, keyboard
shortcuts, file drags, mouse input, cursor updates, multi-format clipboard,
dialog completion and close. Tray icons and desktop notifications have
no automated desktop service check. The demo additionally requires the
[pinned Dawn runtime](../../gpu/README.md) at `build/gpu/libvel_dawn.so`.
The bounded mode presents three frames through Vulkan and resizes once.
The tests passed on Linux with both Vel backends, Xvfb and SwiftShader.
The Wayland command starts Weston with a headless output and the kiosk
shell on a private socket. It forces the Wayland backend and runs the same
smoke, including both open and save dialogs. The portal command starts an
isolated X11 session and places the [upstream FileChooser test service](fake_portal.py)
on a private D-Bus session. It checks the X11 parent, file filters, save
name, request IDs and percent-decoded paths. This requires
`dbus-run-session` and Python with `dbus` and `gi`. In Debian, install
`weston`, `dbus-daemon`, `python3-dbus` and `python3-gi`. Both checks
passed on Direct and LLVM with Weston 14.0.2 and Xvfb respectively.

Use `VEL`, `CC`, `CFLAGS`, `WINDOW_LIBS` and `XVFB` or `WESTON` for alternative tool or
header/library locations. The Linux check builds
`build/window/native/libvelwindow.so`. To run interactively afterwards:

```sh
cd window/bridge
LD_LIBRARY_PATH=../../build/window/native vel run --backend=llvm -O2
```

Move the mouse to adjust the clear color and IME caret, press Space
to animate, or use Ctrl+O and Ctrl+S to open file dialogs. Text,
composition and dialog results are logged. The supplied demo target
loads the Linux Vulkan build of Dawn. The other native surface
constructors have not been tested with their platform runtimes.

## Windows and macOS

```sh
python3 window/bridge/check.py windows
python3 window/bridge/check.py apple-objects
python3 window/bridge/check.py appkit
```

The Windows command cross-links a Vel MSVC object with the Win32
bridge and the MinGW CRT via Zig 0.14.1. Use `ZIG` for an alternate
executable path. Launch `build/window/smoke.exe` on a Windows desktop.
The Apple object check cross-compiles the Vel smoke for arm64 and
x86_64. The AppKit command additionally needs a macOS 14+ session,
Xcode command line tools and the Apple frameworks. It tests IME,
keyboard input, resizing, clipboard, CAMetalLayer and detached
CALayer/IOSurface transactions. Both desktop tests change the
clipboard. Use a disposable session for testing.

**The Windows executable linked and Apple Mach-O objects compiled on
Linux. Windows execution and Apple SDK compilation, linking and
hardware tests remain unverified.** These cross-checks cover the
low-level bridge and smoke executables. Full typed desktop applications
on those targets still need host verification.

See [browser smoke](../browser/README.md) for Chromium.

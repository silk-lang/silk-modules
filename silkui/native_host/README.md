# Silk UI native host

`BridgeWindows` runs Silk UI roots in real OS windows through the native window
bridge (`window/bridge`, Wayland, X11, Win32 and AppKit). It implements
`uiRootWindows.WindowSystem`, so `uiWindowHost.WindowHost.run` opens one native
window per root, routes input, and presents each painted frame through WebGPU
(one Dawn device and surface per window, `writeTexture` then `present`).

It also exposes the bridge clipboard (`writeClipboard`, `writeClipboardItem`,
`readClipboard`, `readClipboardType`) and IME state (`setIme`) on every
backend, not only X11.

## Frame copies

A host can read presented frames back from the GPU, as the original Silk's window host
does for the inspector's `liveFrames`. Call `allowCopies` before the first
frame, then `requestCopy(window)` (or `ANY_WINDOW`) before a frame. That
frame is copied into a mappable buffer before it is presented and read
back after. `takeCopy` then returns a `FrameCopy` with the window, the row
stride, the size, the byte order (`bgra`) and the time the frame took, and
`copyRows` holds the bytes. Where the surface allows it, the surface
texture itself is copied (`surface` is true). Otherwise the frame's bytes
go through a texture of their own. Frames without a request cost the
same as before: no extra texture, buffer, copy or wait.

`gpuReadyAt` is the `Instant` time, in nanoseconds, when the first
window's WebGPU device was ready. Hosts report it as the original Silk's `gpuMs`.

## Checking

```sh
python3 window/bridge/check.py linux   # builds build/window/native/libsilkwindow.so
silk task graphics prepare              # downloads build/gpu/libsilk_dawn.so
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json python3 silkui/native_host/check.py
```

The check builds `native-host-smoke` with both backends and runs it under Xvfb
and headless Weston. The smoke opens a main root and a palette root, presents
at least three frames in each window, reads the first presented frame back
from the GPU and checks its color, and checks a clipboard round trip.

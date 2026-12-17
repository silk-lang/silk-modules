# Silk UI native host

`BridgeWindows` runs Silk UI roots in real OS windows through the native window
bridge (`window/bridge`, Wayland, X11, Win32 and AppKit). It implements
`uiRootWindows.WindowSystem`, so `uiWindowHost.WindowHost.run` opens one native
window per root, routes input, and presents each painted frame through WebGPU
(one Dawn device and surface per window, `writeTexture` then `present`).

It also exposes the bridge clipboard (`writeClipboard`, `writeClipboardItem`,
`readClipboard`, `readClipboardType`) and IME state (`setIme`) on every
backend, not only X11.

## Checking

```sh
python3 window/bridge/check.py linux   # builds build/window/native/libvelwindow.so
vel task graphics prepare              # downloads build/gpu/libvel_dawn.so
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json python3 silkui/native_host/check.py
```

The check builds `native-host-smoke` with both backends and runs it under Xvfb
and headless Weston. The smoke opens a main root and a palette root, presents
at least three frames in each window, and checks a clipboard round trip.

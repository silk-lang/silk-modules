# Node X11 host

Run trusted applications from this directory on Linux with Node 24, an X11 display and `libX11.so.6`. The library is loaded dynamically. This optional target is separate from the [headless Node host](../) and [SilkJS window](../../window/).

```sh
silk run --target window -O3 -- ../../examples/demo.js
silk run --target window -O3 -- ../../canvas/demo.js
silk run --target x11 --backend=direct --cfg allocChecks
silk run --target x11 --backend=llvm -O3 --cfg allocChecks
```

The X11 test writes to the real clipboard. Use a disposable Xvfb display. The [smoke test](smoke.mjs) verifies live X11 readback of a CSS box and Canvas 2D surface, exchanges UTF-8 text and HTML clipboard items, checks hit testing and geometry after a style change and resize, then requests window closure.

The [interaction fixture](interaction.mjs) is for an external client on that display. After startup, read the clipboard text `from Node`, replace it with `external`, click at (60, 70) and type `a`. The application checks that preventing the press retains input focus, that exactly one click repaints the button, and that Node reads the external clipboard. The fixture was checked using XTest and xclip on Xvfb.

Use `import { desktop } from '@silkui/window'` to set the title, resize, show, hide, minimize, toggle full screen, request closure or quit. The initial viewport is 1040 × 720 with 4096 node slots. The Silk adapter applies only new bridge operations, reuses the SilkJS scene cache for layout and rendering, and delivers input previews to Node before executing default actions. The clipboard supports plain text, HTML and PNG. Node drives frames by timer and polls the X connection between callbacks. Long JS jobs can delay X events and clipboard service.

This host handles one window. It does not expose a WebGPU presentation device, menu/tray/dialog integration, arbitrary native window modules, worker-side rendering, or an inspector. Window-manager operations require a cooperating window manager.


The [retained read adapter](../retained.mjs) supplies current bounds and hit tests to both JS cores. The [npm test](../../bench/npm-check.mjs) also exercises scrolling, numeric metrics, resize and intersection callbacks. Numeric metrics use rectangular border boxes and the immediate parent for offsets. Fragmentation, chrome around the content box, smooth scrolling, scroll snapping, transforms and occlusion remain approximate or unsupported.

Scroll-only frames preserve the prepared scene. They repaint translated bounds, update hit testing and deliver observer changes. Other pending writes, viewport changes and interaction state still invalidate preparation. The [React comparisons](../../bench/README.md#react-comparisons-and-conditional-exports) include an upstream scrolling feed with decoded images.

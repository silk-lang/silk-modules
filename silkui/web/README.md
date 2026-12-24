# Silk UI window host in the browser

This runs the shared [window host](../window_host.silk) in a page, as
ui-tree-window's browser host does upstream
([modules/tree/window/browser](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/window/browser)).
A wasm32 build of the program calls `WindowHost.run` with the
[platform-window bridge](../../window/bridge/README.md)'s browser backend as
its window system. Every window is a canvas that
[window-host.js](../../window/browser/window-host.js) makes in the page, and
waiting for the next event suspends the module through JSPI, so the page
keeps running between frames.

The client paints a frame into the module's memory. [app-host.mjs](app-host.mjs)
uploads it to a texture and draws it on the window's canvas through WebGPU, at
the canvas's device size. It also supplies the C library calls a freestanding
Silk module imports (a heap over the module's memory, `memcpy` and the math
functions).

```js
import { runApp, unsupported } from './app-host.mjs';
if (!unsupported()) await runApp({ wasm: './app.wasm', container: document.body });
```

`runApp` also takes `entry` (the export to call), `imports` (more `env`
functions the module imports) and `windows`, which hears `{ close(id) }`
to ask a window to close as a desktop's close button would. The guide's
window examples ([loom/guide/window.html](../../loom/guide/window.html))
use all three.

Serve `app-host.mjs` next to `window-host.js`, `imports.js` and `keys.js`
from `window/browser`. The page needs WebGPU and WebAssembly JSPI (Chrome or
Edge 137 or later). `runApp` resolves to the entry point's return code once
the last window closes.

[main.silk](main.silk) is the counter from upstream's demo: a button that
says "Click me" until it is clicked. Build and check it with:

```sh
silk build --target ui-web-window --backend=direct -O3
xvfb-run -a node silkui/web/test.cjs .silk-cache/out/ui-web-window
```

The test reads each frame back from the canvas texture. It checks the
background, the button, its label and the button's color after a click. It
starts Chromium with a window because headless Chromium loses its WebGPU
instance once a canvas is configured; set `WEBGPU_HEADLESS=1` where
headless works.

To build for wasm32, the X11 parts of `silkui/cursors.silk`,
`clipboard_host.silk`, `coalesce.silk`, `root_windows.silk` and the bench and
X11 entry point in `window_host.silk` are only compiled for targets with an
operating system.

## Differences from the original

- Frames are painted on the CPU by the client and uploaded. The original
  renders the tree with its GPU renderer on the canvas, and in a worker with
  an OffscreenCanvas and a main-thread compositor when the browser allows it.
- There is no screen reader mirror of the tree, no localStorage for text an
  app keeps, and no `?check` mode yet.
- The counter's frame has the window's logical size and is stretched to
  its device pixels, so its text is not sharper on high-density screens.
  A client can present frames at device size instead, as the guide's
  window examples do (loom/guide/native/web.silk).

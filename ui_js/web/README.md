# UI JavaScript on WebAssembly

The browser runs application modules and callbacks, while a freestanding Silk guest runs the same retained `silkui.Tree`, CSS cascade, layout and hit testing used by the desktop bridge. The host batches mutations into a little-endian byte stream, passes one batch to the guest per frame, and imports draw records into Canvas 2D. No JSPI, native libraries or npm dependencies are required.

## Build and test

Use the repository root and a Silk toolchain with freestanding Wasm imports and a freestanding-compatible `std.mem.ops`. These commands use the locally installed compiler and Node 24.

```sh
build/selfhost/bin/silk --root . --backend=direct --target wasm32-unknown-unknown \
  --cfg wasmHostImports -O2 -o /tmp/ui-js-web.wasm ui_js/web/app.silk
node ui_js/web/tests.mjs /tmp/ui-js-web.wasm
node ui_js/web/demo-test.mjs /tmp/ui-js-web.wasm
node ui_js/web/bench.mjs /tmp/ui-js-web.wasm
```

The checks execute the upstream counter, DOM-style app and 1,082-node demo. They cover hit testing, capture and bubbling, focus prevention, keyboard input, promise updates, CSS state and sheet changes, UTF-8, surface dimensions, truncated messages, slot reuse and mutation buffer compaction. Node exercises the actual Wasm guest with a JS paint sink and a simple CSS declaration parser. For a browser check, install Playwright and set `CHROMIUM` to a Chromium executable if it is outside `/usr/bin`. The browser fixtures use a private page and local assets. They verify actual pixels, image decoding, pointer and keyboard input, selectors, computed styles, selection, layout observers and resizing.

```sh
node ui_js/web/browser-tests.cjs /tmp/ui-js-web.wasm
```

### Silk CSS and Vite applications

Run [the UI package build](../packages/) first to produce the VCS1 compiler and bundles. The stylesheet checks exercise validation, insertion, replacement, removal, sibling selectors and compaction of retained guest strings. The browser checks load Vite's output directly and exercise plain, React, Foldkit and text showcase apps. React and text showcase use the emitted `app.vcs` alongside `app.js`. A React counter built with the original plugin alone loads its SILKCSS `app.sheet`. Pass the npm workspace as the second argument of `stylesheet-tests.mjs` to also compare a rule compiled by the upstream compiler.

```sh
node ui_js/web/stylesheet-tests.mjs /tmp/ui-js-web.wasm
node ui_js/web/npm-tests.cjs /tmp/ui-js-web.wasm build/ui-packages/f*/js/examples/
```

An optional Three.js test verifies real WebGPU output by reading back colored pixels and delivering a click. It launches an isolated Chromium with software WebGPU enabled. This command uses Debian's Chromium SwiftShader driver.

```sh
VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json \
  node ui_js/web/npm-tests.cjs /tmp/ui-js-web.wasm build/ui-packages/f*/js/examples/ three-canvas
```

The desktop builds of `browser-globals`, `effect-ui-showcase` and `prosemirror-editor` use `@silkui/core/globals`, which installs its own document. For these apps the test runs the bundle through [page-globals.mjs](page-globals.mjs) in memory. It uses the installation of Rolldown next to the Vite project to redirect unbound browser identifiers to a separate page object. Chromium keeps its own document and canvas. The adapter does not provide security isolation. To write a browser bundle for a static site, run the conversion after the Vite build and load the output as the app module.

```sh
node ui_js/web/page-globals.mjs build/ui-packages/f*/js/examples/browser-globals/dist/app.js /tmp/browser-app.js
```

The tests check the browser globals example's platform checks, keyboard input, history and mutation observers, the Effect showcase's SVG decoding, and a ProseMirror document transaction and rendered change. These checks cover initial integration. Native editing behavior such as IME composition is still incomplete.

The benchmark varies the opacity of 512 fixed-size nodes. It measures the median of 20 frames after five warmups. This includes JS encoding, Wasm layout and JS draw callbacks, excluding rasterization. Supply additional Wasm files on the same invocation for comparison. Paint-only changes to opacity and colors preserve layout when every layout declaration still matches.

## Run the page

Place the generated binary at `ui_js/web/app.wasm` and serve the `ui_js` directory as static files. Open `/web/browser/index.html` for the starter page or `/web/browser/index.html?small` for the smaller interactive example. The import map routes `@silkui/core` to the local ES module. Keep that map in your page when loading unbundled examples.

```js
import { runJsApp } from './web/browser/js-host.js';
const host = await runJsApp({
  wasm: '/web/app.wasm',
  app: '/examples/demo.js',
  container: document.querySelector('main'),
});
```

For bundled apps pass `styles: '/app.vcs'` in the options to load the compiled sheet. `host.ui.styleSheet(action, id, bytes)` accepts VCS1 bytes or base64. Actions 0, 1, 2 and 3 validate, add, update and remove a sheet. Sheets from the original Silk compiler (SILKCSS, such as the `app.sheet` the upstream plugin writes) convert to VCS1 inside the guest first. WebGPU contexts normally draw to a browser canvas. On software adapters that cannot share a texture with Canvas 2D, pass `gpuReadback: true` to render to a device texture and stage the last completed RGBA8 or BGRA8 picture. Readback permits a single outstanding mapping and can lag a frame.

Give the container a definite width and height. The host sizes its canvas for the device pixel ratio. Use one application per page since core installs global APIs. `host.close()` detaches the host's input listeners and cancels its pending frame. Applications own any timers or callbacks that they schedule.

## Scope

- Supports create, mount, reparent, destroy, text, inline and state styles, focus, pointer capture, wheel scrolling, listener masks, basic keyboard input, browser image decoding, static SVG icon resources and canvas contexts. Raw calls use the upstream opcodes in `browser/wire.mjs`. Unsupported opcodes fail explicitly. A malformed batch can apply earlier valid records. Discard that instance after failure.
- `host.setCSS(text)` and root adopted sheets send uncompiled CSS through extension opcode 39. The guest matches ancestor paths with element, id, class, language, interaction state and up to eight other attributes per node. It computes sibling groups only when a selector needs them. Up to 64 compiled sheets of 1 MiB each are supported, subject to the overall page limit. Layout uses the Silk cascade. The renderer uses a subset of paint properties. Full CSSOM selector parity, keyframes, virtual list requests, rich editor operations, dynamic SVG and browser accessibility mirroring are open.
- Text uses browser measurement with a sans-serif fallback and single-line placement. Full shaping, wrapping, IME composition, complex selections, transforms, advanced clipping and synchronization with browser GPU presentation remain open. The browser provides its own clipboard and timers.
- Up to 4,095 live nodes, 128 ancestors per CSS path and 128 cascade entries per node. A 2 MiB page holds live guest strings and new mutations. On pressure the guest copies live strings to a second page and releases the previous page. Destroyed node slots are reused. Oversized batches raise an error instead of overwriting live strings.

## LLVM cross-check

With LLVM 19's `wasm-ld` on PATH, use the same build command with the LLVM backend. Silk exports the guest's explicit entry points, including `tabIndex`, and the WebAssembly memory.

```sh
build/selfhost/bin/silk --root . --backend=llvm --target wasm32-unknown-unknown \
  --cfg wasmHostImports -O2 -o /tmp/ui-js-web-llvm.wasm ui_js/web/app.silk
node ui_js/web/tests.mjs /tmp/ui-js-web-llvm.wasm
node ui_js/web/demo-test.mjs /tmp/ui-js-web-llvm.wasm
```

## Local application server

From `ui_js`, use the guest built above with the loopback server.

```sh
silk run --target web-server-tests --backend=direct -O3
node --test web/browser/*.test.mjs
silk run --target web-server --backend=direct -O3 -- /tmp/ui-js-web.wasm 8080
```

Open `http://127.0.0.1:8080/?small` for the counter or `/` for the demo.
An optional final argument selects a bundled application module. The server
also exposes the browser host modules under `/ui/tree/window/browser/` and
`/ui/js/web/browser/`. Each request reads the current guest and source files.

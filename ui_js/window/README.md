# Silk UI JavaScript window host

The window package runs a JavaScript module in [SilkJS](../../silkjs/) with [@silkui/core](../core.js), a retained [SilkUI tree](../../silkui/), CPU text, box, image and Canvas 2D rendering, and an [X11 or headless platform](../../window/). The port follows the upstream [JS host](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/window) and its [window entry points](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/silkui/window).

## Run

From this directory, with Silk on the path and an X11 display available, run the counter or the larger animated starter page.

```sh
silk run --target window -O3 -- ../examples/app.js
silk run --target window -O3 -- ../examples/demo.js
silk run --target window -O3 -- ../canvas/demo.js
silk run --target window -O3 -- smoke.js ../../fonts/fixtures/NotoSans-Regular.subset.ttf
```

[The CLI](run.silk) takes a JS module and an optional font file. Its defaults are 480 × 320, 4,096 node slots and DejaVu Sans from `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf`. [The smoke app](smoke.js) exits on the second animation callback. Run trusted scripts only. Scripts can interact with the real clipboard and any native functions registered by the embedding application.

```js
import { createBox, createText, mount } from "@silkui/core";
import { desktop } from "@silkui/window";

desktop.setTitle("Counter");
const label = createText("Click here");
const button = createBox({ width: 160, height: 48, backgroundColor: "#e5ecff" }, label);
let value = 0;
button.addEventListener("click", () => { label.data = "Count " + ++value; });
mount(createBox({ width: 480, height: 320 }, button));
```

## Web views

The [Linux WebView backend](../../ui_webview/) records page state, placement, navigation and input in memory. It has the same headless behavior in X11 and headless windows. It loads no remote content and renders no page overlay. The view tracks its node's clipped layout bounds. Screenshots transfer an opaque white RGBA buffer directly to the VM.

```js
import { createBox, createWebView, mount } from "@silkui/core";

const node = mount(createBox({ width: 240, height: 100 }));
const page = createWebView(node);
page.ontitlechange = event => print(event.title);
page.opened.then(ok => {
  if (ok) page.loadHtml("<title>Guest book</title>");
});
```

[The integration test](webview_tests.silk) covers navigation approval, snapshot and screenshot promises, input, focus, visibility, unsupported operations and data clearing. The package also exports `clearWebViewData` and `quit` from `@silkui/core`.

## Images and Canvas 2D

Use `createNode("svg")` for an inline icon and `createSvgElement("rect")` or another SVG tag for its descendants. The window uses the root's width and height attributes for intrinsic size. CSS controls layout and supplies `currentColor`. The [retained renderer](../markup.silk) reuses the parsed document and sampled pixels across repaints and requests frames for visible animated icons. Descendants participate in the SVG document and share the root's layout and hit target.

[The upstream canvas demo](../canvas/demo.js) exercises text metrics, transformed and stroked text, paths, clipping, gradients, patterns, shadows, blending, checkerboard scaling and pixel readback. Click the drawing to run its pixel checks. The label changes to `CLICKED` on success.

```js
import { createCanvas, createImage, mount } from "@silkui/core";

const canvas = mount(createCanvas(320, 240));
const ctx = canvas.getContext("2d");
const image = createImage("asset:photo-01.jpg");
image.decode().then(() => {
  ctx.drawImage(image, 0, 0, 320, 240);
  ctx.fillStyle = "white";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("Silk UI", 16, 32);
  canvas.toBlob(blob => print(blob.type, blob.size));
});
```

[The decoder](images.silk) accepts PNG, JPEG and static SVG. It applies the codec's sRGB color conversion and JPEG orientation, then publishes premultiplied RGBA pixels. Data URLs accept base64 and percent encoding. The default resolver recognizes `asset:orbit.svg` and the [bundled photos](../../ui_assets/) from `asset:photo-00.png` to `asset:photo-11.jpg`, alternating between PNG and JPEG. To supply other names, set `settings.images.resolve` to a function taking `(AllocRef, str)` and returning `Result<ByteBuf, AllocError>`. Return an empty buffer for an unavailable image. The default resolver does no external I/O.

Images expose natural dimensions, `complete`, `decode()`, and load and error events. Replacing a source suppresses its earlier pending notification. Use `createImageBitmap` to snapshot a canvas, image, blob, byte view, image data or another bitmap. [Native sampling](bitmap.silk) supports transparent crops, negative rectangle sizes, vertical flipping, nearest-neighbor and smooth scaling. Call `close()` on a bitmap to release its native pixels. Nodes keep their backing surfaces through reparenting.

[The JS context](canvas.js) retains paths, transforms, clips, paint state and a reusable command array. [The host](media.silk) frames batches for [the shared Silk rasterizer](../canvas/). It submits at the next microtask or before a synchronous read. Pixel transfers use the SilkJS binary prelude and typed arrays. PNG output is available via `toBlob` and `toDataURL`. Native codecs run on the calling thread. Promise and callback delivery uses the JS job queue. The maximum stored surface is 16,777,216 pixels. SVG rendering uses intrinsic dimensions or the viewBox, with a fallback viewport of 300 × 150. Animated frames, external SVG resources, network fetch, background decode, object URLs, canvas filters and exact browser font matching remain open.

Run `python3 embed.py` in this directory after editing [media.js](media.js), [canvas.js](canvas.js) or [bitmap.js](bitmap.js). The embedded scripts keep the host independent of the working directory.

## Optional WebGPU

Prepare [Dawn](../../gpu/README.md) first, then set `Settings.gpuLibrary` or the CLI environment variable `SILK_GPU_LIBRARY`. Disabled by default, this enables `navigator.gpu` and the `@silkui/gpu` module. See [the adapter](../gpu/) for supported descriptors and synchronization limits.

```sh
silk run --target gpu -O3 --cfg allocChecks
SILK_GPU_LIBRARY=../../build/gpu/libsilk_dawn.so silk run --target window -O3 -- gpu.js
```

[The example](gpu.js) submits a scissored triangle to a WebGPU canvas. The host reads the texture into the retained CPU painter. The automated test verifies the resulting frame without opening an X11 window.

## Embedding

Add a path dependency on this directory in the consumer's `silk.toml`. Import the package using the dependency name.

- `Settings.make(title, width, height)` initializes window options, 1,024 node slots, a white background and disabled app exports. The capacity must exceed the highest allocated node ID, including any subsequently destroyed IDs.
- `release(allocator, settings, Bundle.text(source), fontPath)` runs a Linux X11 application. `program` accepts an explicit `Platform` and parsed font faces. The headless loop returns once there are no queued events or pending visible frames.
- For manual event pumping use `JsApp.make`, then `start(&mut tree)` and `feed(&mut tree, &event)`. Use a tree with the same capacity. A false result signals termination. Supply parsed font faces whose backing bytes live through the last turn. Destroy the tree before the VM because node values and style strings reference VM storage. Register additional ES modules with `ui_js.addSource` on `app.vm.program` before start.
- [Native exports](natives.silk) use `settings.natives.dispatch`. The dispatcher receives an allocator, the exported ID and borrowed `ui_js.Arg` values. It returns an owned `Reply` or allocation error. Call it from JavaScript with `__ui.native(id, ...arguments)`. The first eight arguments fit in stack storage. See [the headless tests](main.silk) for argument checks and thrown errors.
- [The host](lib.silk) processes cancelable input before default actions and suppresses duplicate delivery of the previewed record. It applies only the new bridge operations each turn. CSS, paragraph layout, glyph masks and pixel storage are retained. The scene tracks per-node state and text revisions. Adopted stylesheets trigger broader recalculation because selectors can depend on other nodes. An unchanged expose presents cached pixels.

The desktop module supports title changes, show, hide, minimize, fullscreen toggle, content resize, quit and the numeric shell protocol. Window events include resize, scale, focus, blur and cancelable close requests. The clipboard supports plain text through `navigator.clipboard` and native editor commands. The headless adapter additionally models notification, tray, shortcut, dialog, menu, badge, progress, URL, reveal and file-drag requests. It records those operations for tests. The X11 shell returns zero for unavailable requests. Shell answers run as microtasks. Desktop event numbers follow the upstream `shellEvent` protocol.

## Validation

Run the headless tests from this directory. Run the native tests on a disposable Xvfb display without a window manager. They exercise the X server and overwrite the display's clipboard.

```sh
silk run --target tests --backend=direct --cfg allocChecks -O3
silk run --target tests --backend=llvm --cfg allocChecks -O3
xvfb-run -a silk run --target x11 --backend=direct --cfg allocChecks -O3
xvfb-run -a silk run --target x11 --backend=llvm --cfg allocChecks -O3
```

[The shared checks](checks.silk) load the upstream counter, verify glyph production and focus, click through the platform, check capture and bubbling, inspect the promise-driven label change, and compare the normal and hovered pixel colors. On X11 the click travels through `XSendEvent` and colors are read from the mapped window. Tests cover canceled text input, paste, the IME caret, frame reuse and a canceled close followed by an accepted close. Additional headless checks cover adopted CSS, native replies, menus, shell events, file drops, resizing and timer-driven termination.

[Media checks](media_tests.silk) run the original canvas demo, trigger its click handler and verify the resulting label. [Additional cases](media_tests.js) cover image events, intrinsic dimensions, clipped snapshots, flip and resize behavior, PNG round trips, typed readback, backing-store resets and blob text. Several cases follow the upstream [browser globals tests](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/packages/core/test/browser-globals.test.js).

[The headless benchmark](bench.silk) runs 32 frames with 256 solid rectangles per frame and checks the final pixel. To measure total process time and peak resident memory on Linux, first build and then run the executable in fresh processes.

```sh
silk run --target media-bench --backend=direct -O3
python3 - <<'PY'
import os, statistics, time
exe = ".silk-cache/out/media-bench"
samples = []
for _ in range(5):
    start = time.monotonic_ns()
    _, status, usage = os.wait4(os.posix_spawn(exe, [exe], os.environ), 0)
    assert status == 0
    samples.append(((time.monotonic_ns()-start)/1e6, usage.ru_maxrss))
print("Median milliseconds and KiB", *map(statistics.median, zip(*samples)))
PY
```

On the shared Linux host, switching from an intermediate implementation with a JS object per coordinate to a reusable array reduced the five-run median from 749 ms and 93,632 KiB to 313 ms and 9,728 KiB. These process timings include VM startup and varied with competing workloads. They compare two Silk implementations of the same benchmark. The original Silk application has yet to be benchmarked.

For a bounded run of the 1,000-dot upstream demo, append a shutdown callback to a temporary copy. The first animation turn reaches the display before shutdown. Repeat with `--backend=direct` for the other backend.

```sh
mkdir -p .silk-cache
{
  cat ../examples/demo.js
  echo 'requestAnimationFrame(ms => requestAnimationFrame(() => desktop.quit(0)));'
} > .silk-cache/demo-smoke.js
xvfb-run -a silk run --target window --backend=llvm --cfg allocChecks -O3 -- .silk-cache/demo-smoke.js
```

## Limits

This is a single-window, single-thread host. It accepts source modules. Upstream precompiled JS images, sheet watching, inspector integration, asynchronous native workers, page zoom, custom title bars, native desktop services beyond the X11 platform, rich clipboard items and native edit menus remain open. Timers run on visible frame turns. A hidden or minimized window can suspend timers. The runner polls X11 at four millisecond intervals when idle.

Text uses the configured faces with size and foreground inheritance. Calling `getSelection()`, registering a selection listener or enabling an editable host opts the page into document selection. [The window adapter](document.silk) translates UTF-16 DOM positions to native byte offsets and maps mouse selections back to the same live nodes. [Selection checks](document_tests.silk) verify that highlights can change without reshaping text. CSS font matching, selection across visually reordered runs, inline SVG tree mutation and zero-copy GPU compositing still need integration. See the [JavaScript bridge limits](../README.md) for CSSOM, DOM and VM constraints. The VM retains allocated objects and interned strings, and the bridge retains mutation history. Long-running animations can grow memory usage. The tests verify retained work on unchanged frames. End-to-end performance parity against the original Silk runtime remains unmeasured.

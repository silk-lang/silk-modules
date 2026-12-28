# SilkUI launchers for Loom

These adapters port the [SilkUI Loom hosts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom/modules/silkui).
One [counter](counter.silk) supplies the model, message handlers and subscriptions
for three targets. The example and two stylesheets come from
`silk-ui/modules/silkui/examples/loom`. The user can decrement, increment
and reset the count. The retained canvas and X11 trees also accept Up and
Down shortcuts. The browser DOM preserves native button behavior.

## Build and test

Run from the silk-modules repository root with a current self-hosted Silk
compiler. The Direct DOM and Feed builds require only Silk. The
[build task](build.silk) compiles the Wasm guest, adapts its browser imports
and copies the matching page, styles and host into `build/wasm/direct`.

```sh
silk task loom-wasm
silk task loom-wasm feed
silk task loom-wasm all --out-dir build/demo
silk task loom-wasm --help
```

The default guest is the DOM counter. `all` builds both the counter and the
virtual message list. The existing `sh loom/wasm/build.sh direct [dom|feed]`
commands delegate to this task. The optional shell launchers accept a
compiler path in `SILK`. LLVM WebAssembly needs the compiler fix that
declares imported function pointers as functions when materializing
aggregates. An older compiler may fail linking `counter.route` with
`WASM_SYMBOL_TYPE_DATA`. LLVM also needs `wasm-ld` on PATH or the
`WASM_LD` environment variable.

```sh
export SILK=silk
sh loom/wasm/build_canvas.sh direct
sh loom/wasm/build.sh llvm
sh loom/wasm/build_canvas.sh llvm
```

Serve the resulting `build/wasm/direct/` or `build/wasm/llvm/` directory
over HTTP. Open `loom-dom.html` for the DOM version or `loom-canvas.html`
for canvas. Worker selection is automatic. Pass `?worker=0` or `?worker=1`
to the DOM example to choose a thread explicitly. No WASI runtime is needed.

For the following checks, use Node, Playwright and Chromium. Set
`CHROMIUM` if it is outside `/usr/bin/chromium`. The tests route requests
to local build outputs and require no server.

```sh
"$SILK" --root . --backend=direct -O0 -o build/wasm/loom-ssr loom/wasm/ssr.silk
node --test loom/wasm/web/*.test.mjs
for backend in direct llvm
do
  node loom/wasm/dom_tests.cjs "$backend" || exit 1
  node loom/wasm/canvas_tests.cjs "$backend" || exit 1
done
```

The [DOM tests](dom_tests.cjs) mount the real Wasm app in Chromium on the
main thread, in a worker and on top of the output of the native [SSR
program](ssr.silk). They check actual clicks, stable text node identity,
style order, navigation and ports. The guest checks include invalid records,
stale tokens, reentrant calls, timers, frame delivery and unchanged heap
high-water mark across 10,000 updates following warm-up. The [canvas
tests](canvas_tests.cjs) check rendered pixels at device scale two, click
and keyboard handling, resize, sheet replacement, rejection of a malformed
compiled sheet and polling for changes. Both backends passed these checks.

## DOM guest

[Page](page.silk) ports the ten calls in `loom/dom/src/page.silk`. Implement
the two guest exports as in [dom.silk](dom.silk). A fresh instance accepts
one page at a time. `silk_ui_open` returns a generation token and
`silk_ui_call(token, op, a, b, c)` returns a number or -2 on failure.
An additional `silk_ui_close` export allows explicit disposal and reopening.
The allocator reuses sized blocks from a 4 MiB pool per instance. Event
scratch space is limited to 1 MiB. The builder emits the first mutation
batch with the same IDs as SSR markup. Subsequent messages call the
application's patch function, which emits only the changed count text in
this example. There is no automatic conversion from a new HTML view to
an incremental mutation list.

| Op | Input or result |
| --- | --- |
| 0 | Start at viewport width, height and clock seconds |
| 1 | Reserve a bytes, returning a scratch address |
| 2 | Send the first a bytes as a page event at b seconds |
| 3 | Tick at a seconds, with nonzero b for an animation frame |
| 4 | Resize to width a and height b |
| 5 | Read the next timer deadline in seconds, or -1 |
| 6 | Check animation-frame demand |
| 7 | Navigate to the first a UTF-8 bytes, including before start |
| 8 | Post a port name of a bytes followed by a payload of b bytes |
| 9 | Receive a virtual list report of a bytes |

Use `hooks.virtualRows` to consume the [validated list report](report.silk)
and write spacer mutations. `Report.update` adapts row measurements to
SilkUI's variable-height index. The app owns row bindings and retains
focused or active rows using each port's IDs. Geometry uses the original
19-byte measurement layout. The guest can receive replies through
`app.post(name, text)`. The counter subscribes to `increment`, `reset`,
`timer`, `frame` and `navigate`. General asynchronous command execution
still requires an application host.

The [original JavaScript host](web/silk-ui-dom.js) and its two Node tests
are copied from `loom/modules/loom/dom/js`. The [Silk import adapter](imports.silk)
changes the module of Silk's freestanding browser imports from `env` to
`dom`, preserving all Wasm section lengths. To adapt a separately built
guest in place, run `silk task loom-imports path/to/guest.wasm`. Repeating the
command on an adapted guest leaves its bytes unchanged. Both the worker and
the main thread use the same guest.

## Virtual message list

[loom-dom-demo](feed.silk) starts with 100,000 messages in the original
eight-word vocabulary. A browser reports the scroll port and measured
row heights to the Silk model. It uses SilkUI's variable-height index with
a 56-pixel estimate, a 4-pixel gap and 200 pixels of overscan. Focused
and active rows stay mounted even outside that interval. The document
updates the accessible position and item count when a row is added.

```sh
for backend in direct llvm
do
  sh loom/wasm/build.sh "$backend" feed || exit 1
  node loom/wasm/feed_tests.mjs "$backend" || exit 1
done
```

Serve the output directory and open `loom-feed.html`. Use `?worker=0` for
the main thread or `?worker=1` for a worker. [The tests](feed_tests.mjs)
adapt all 13 assertions from the upstream demo's Chromium check, including
a two-million-pixel scroll, 30 smaller upward steps, focus retention
through a prepend and Tab order. The model derives message keys from the
index. It reserves 30,000 leading positions so a prepend can move the
origin without copying a list or rebuilding its measurements. This demo
disables Add when those positions are exhausted.

To use the same host for another list, call `html.virtualPort(extent)`
when decorating an empty container in a hydrated view. On its first
viewport report, mount rows and send `Batch.virtualList` with the space
before each row and after the last. Update the mounted range when
measurements or viewport reports arrive.

## Canvas and X11

The [canvas guest](canvas.silk) uses Loom's retained driver, SilkUI hit
testing and focus dispatch, CSS cascade, and Silk box layout. The browser
adapter provides `main`, `mainWithSheets`, `mainWithSheetUpdates` and
`mainWithRuntimeSheets`. Pass settings with a canvas and optionally a title,
Wasm source and error callback. The runtime entry accepts CSS text or
encoded sheets. The compiled entry expects Silk `css.CompiledSheet` bytes.
The browser scales the backing store for device pixels, coalesces redraws
through animation frames and draws with Canvas 2D. Call `replace(index,
sheet)` for a single update and `close()` to detach the observer, events
and polling. The transfer limit is 256 KiB per sheet.

The [native launcher](../window_loom.silk) accepts Settings, a typed tree
driver, caller-owned node and layout arrays, drawing and restoration
callbacks, and the initial sheet bytes. Use `Compiler.Off` for
build-compiled styles or `Compiler.Runtime` for CSS source. The [example](../window_counter.silk)
uses the bundled Noto Sans font, CPU compositor and X11. The native and
canvas hosts copy their input sheets, adopt in order and optionally poll
one additional override every 500 ms. Failed replacement leaves the
previously adopted sheet in place. The counter passes the theme's root
accent into the count style.

```sh
silk run --target loom-window-counter --backend=llvm -O3
silk run --target loom-window-counter --backend=direct -O3 -- --watch my-override.css
silk run --target loom-window-counter --backend=direct -O3 -- --check
silk run --target loom-window-counter --backend=llvm -O3 -- --check --compiled
```

Use a disposable unobscured 24-bit X server for the two checks. They click
the button by role, verify the count and adopted accent, and read a window
pixel. In interactive mode the example honors `SILK_UI_INSPECT`. The
native launcher disables the inspector by default. It requires the caller
to opt in through Settings. The counter does not implement state restoration.

These targets share the retained [counter view](retained.silk). The Wasm
canvas guest specializes its storage and drawing commands to that view.
The full JSPI and WebGPU canvas runtime, automatic component-to-tree
generation, native system font discovery, platform title bar customizations,
Metal HUD, complete accessibility, full inspector editing and upstream
binary stylesheet compatibility remain open. No timing comparison with
the original Silk implementation has been established.

## Ghostty terminal

The optional [terminal guest](terminal.silk) links Silk and the upstream
libghostty-vt 1.0.1 archive in one freestanding Wasm module. Its demo
shell runs entirely inside the page. It supports `help`, `echo`, `colors`,
`seq N` and `clear`. It has no access to the host shell, PTY or files.
Use the [native Ghostty demo](../../ghostty/README.md) for a PTY.

Use Zig 0.17, a Silk compiler with LLVM and `wasm-ld` (tested with LLD 19).
Set `ZIG`, `SILK` and `WASM_LD` for alternate executable paths. This guest
uses LLVM object output to link the external Zig and C objects.

```sh
python3 ghostty_vt/scripts/prepare --wasm-only
sh loom/wasm/build_terminal.sh
node loom/wasm/terminal_tests.cjs
```

Serve `build/wasm/terminal/` over HTTP with MIME type `application/wasm`
for the Wasm file. Open `index.html`. Use the wheel or Shift+Page Up/Down
to scroll. Drag to select, double-click a word or triple-click a line.
Copy with Ctrl+Shift+C or Command+C and paste with Ctrl+Shift+V or
Command+V. The clipboard API requires a secure browser context.

The input textarea stays mounted across SVG updates so composition and
keyboard focus survive. The polite announcement log keeps existing entries
by key. The 32 MiB heap is shared between libghostty-vt and Silk. The
adapter accepts at most 64 KiB of UTF-8 per event. Very large viewports
and scrollback workloads can exceed this budget. Counter and feed guests
keep the smaller 4 MiB heap. The [checks](terminal_tests.cjs) run the
guest directly in Node, assert a stable heap across 128 redraws and
128 reopenings, and drive the live terminal in Chromium, including
clipboard events, IME composition and screen reader announcements.

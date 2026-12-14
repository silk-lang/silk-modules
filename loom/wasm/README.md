# SilkUI launchers for Loom

These adapters port the [SilkUI Loom hosts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom/modules/silkui).
One [counter](counter.vel) supplies the model, message handlers and subscriptions
for three targets. The example and two stylesheets come from
`silk-ui/modules/silkui/examples/loom`. The user can decrement, increment
and reset the count. The retained canvas and X11 trees also accept Up and
Down shortcuts. The browser DOM preserves native button behavior.

## Build and test

Run from the vel-modules repository root. Set `VEL` to a current self-hosted
Vel with `wasmHostImports`. LLVM WebAssembly needs the compiler fix that
declares imported function pointers as functions when materializing
aggregates. An older compiler may fail linking `counter.route` with
`WASM_SYMBOL_TYPE_DATA`. LLVM also needs `wasm-ld` on PATH or the
`WASM_LD` environment variable.

```sh
export VEL=vel
sh loom/wasm/build.sh direct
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
"$VEL" --root . --backend=direct -O0 -o build/wasm/loom-ssr loom/wasm/ssr.vel
node --test loom/wasm/web/*.test.mjs
for backend in direct llvm
do
  node loom/wasm/dom_tests.cjs "$backend" || exit 1
  node loom/wasm/canvas_tests.cjs "$backend" || exit 1
done
```

The [DOM tests](dom_tests.cjs) mount the real Wasm app in Chromium on the
main thread, in a worker and on top of the output of the native [SSR
program](ssr.vel). They check actual clicks, stable text node identity,
style order, navigation and ports. The guest checks include invalid records,
stale tokens, reentrant calls, timers, frame delivery and unchanged heap
high-water mark across 10,000 updates following warm-up. The [canvas
tests](canvas_tests.cjs) check rendered pixels at device scale two, click
and keyboard handling, resize, sheet replacement, rejection of a malformed
compiled sheet and polling for changes. Both backends passed these checks.

## DOM guest

[Page](page.vel) ports the ten calls in `loom/dom/src/page.silk`. Implement
the two guest exports as in [dom.vel](dom.vel). A fresh instance accepts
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

Use `hooks.virtualRows` to consume the [validated list report](report.vel)
and write spacer mutations. `Report.update` adapts row measurements to
SilkUI's variable-height index. The app owns row bindings and retains
focused or active rows using each port's IDs. Geometry uses the original
19-byte measurement layout. The guest can receive replies through
`app.post(name, text)`. The counter subscribes to `increment`, `reset`,
`timer`, `frame` and `navigate`. General asynchronous command execution
still requires an application host.

The [original JavaScript host](web/silk-ui-dom.js) and its two Node tests
are copied from `loom/modules/loom/dom/js`. The [import adapter](imports.mjs)
changes the module of Vel's freestanding browser imports from `env` to
`dom`, preserving all Wasm section lengths. Both the worker and the main
thread use the same guest.

## Canvas and X11

The [canvas guest](canvas.vel) uses Loom's retained driver, SilkUI hit
testing and focus dispatch, CSS cascade, and Vel box layout. The browser
adapter provides `main`, `mainWithSheets`, `mainWithSheetUpdates` and
`mainWithRuntimeSheets`. Pass settings with a canvas and optionally a title,
Wasm source and error callback. The runtime entry accepts CSS text or
encoded sheets. The compiled entry expects Vel `css.CompiledSheet` bytes.
The browser scales the backing store for device pixels, coalesces redraws
through animation frames and draws with Canvas 2D. Call `replace(index,
sheet)` for a single update and `close()` to detach the observer, events
and polling. The transfer limit is 256 KiB per sheet.

The [native launcher](../window_loom.vel) accepts Settings, a typed tree
driver, caller-owned node and layout arrays, drawing and restoration
callbacks, and the initial sheet bytes. Use `Compiler.Off` for
build-compiled styles or `Compiler.Runtime` for CSS source. The [example](../window_counter.vel)
uses the bundled Noto Sans font, CPU compositor and X11. The native and
canvas hosts copy their input sheets, adopt in order and optionally poll
one additional override every 500 ms. Failed replacement leaves the
previously adopted sheet in place. The counter passes the theme's root
accent into the count style.

```sh
vel run --target loom-window-counter --backend=llvm -O3
vel run --target loom-window-counter --backend=direct -O3 -- --watch my-override.css
vel run --target loom-window-counter --backend=direct -O3 -- --check
vel run --target loom-window-counter --backend=llvm -O3 -- --check --compiled
```

Use a disposable unobscured 24-bit X server for the two checks. They click
the button by role, verify the count and adopted accent, and read a window
pixel. In interactive mode the example honors `SILK_UI_INSPECT`. The
native launcher disables the inspector by default. It requires the caller
to opt in through Settings. The counter does not implement state restoration.

These targets share the retained [counter view](retained.vel). The Wasm
canvas guest specializes its storage and drawing commands to that view.
The full JSPI and WebGPU canvas runtime, automatic component-to-tree
generation, native system font discovery, platform title bar customizations,
Metal HUD, complete accessibility, full inspector editing and upstream
binary stylesheet compatibility remain open. No timing comparison with
the Silk implementation has been established.

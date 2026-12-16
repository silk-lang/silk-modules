# Loom source and test index

The 38 manifests in [Silk Loom](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom)
map to these Vel entry points. Several upstream packages share the Vel
`modules` dependency. The Ghostty packages and example programs have
their own manifests. A mapping names where to find the behavior and
checks. See [Loom](README.md), [native examples](examples/native/README.md)
and [Wasm](wasm/README.md) for differences and unsupported features.

| Source manifest | Vel implementation or command |
| --- | --- |
| loom | [Views](mod.vel), [declarative tree views](ui.vel), [update loop](runtime.vel), [instances](instances.vel), [mixed sibling registry](registry.vel), [inherited values](shares.vel), [diff](diff.vel), [dispatch](dispatch.vel) |
| loom-tests | [Core test entry](tests.vel), [declarative view checks](ui_tests.vel), [retained children](instances_tests.vel), [cross-instance propagation](propagation_tests.vel), [inherited values](shares_tests.vel), [per-instance subscriptions](scheduling_tests.vel) |
| loom-dom | [Mutations](dom.vel), [ARIA changes](aria.vel), [retained server markup](document.vel), [automatic templates](dom_templates.vel), [browser checks](dom_template_tests.cjs), [events](dom_event.vel), [page](wasm/page.vel) |
| loom-dom-demo | [Variable-height message feed](wasm/feed.vel), [Chromium checks](wasm/feed_tests.mjs) |
| loom-demo | [Todo](examples/todo.vel), native target `loom-demo` |
| loom-examples | [Examples package](examples/README.md) and [guide](guide/README.md) |
| loom-l0 | [Ordering](l0.vel), [props](props.vel), [service scopes](services.vel) |
| loom-l0-neg-erased-service | [Erased service](neg/erased_service.vel) |
| loom-l0-neg-struct | [Struct visibility](neg/private_struct.vel) |
| loom-l0-neg-union | [Union visibility](neg/private_union.vel) |
| loom-l0-neg-service-row-narrow-2hop | [Two-hop narrowing](neg/service_row_narrow_2hop.vel) |
| loom-l0-neg-service-row-poly-tail | [Polymorphic tail](neg/service_row_poly_tail.vel) |
| loom-l0-neg-service-row-violation | [Scope violation](neg/service_row_violation.vel) |
| loom-components | [Components](components.vel), [controls](controls.vel), [numeric input](numeric.vel) |
| loom-components-demo | [Native demo](examples/native/main.vel), native target `loom-components-demo` |
| loom-components-gallery | [Gallery](examples/gallery.vel) |
| loom-components-tests | [Model checks](examples/tests.vel), [browser checks](examples/browser_tests.cjs), [PNG comparisons](examples/native/goldens.py) |
| loom-navigation | [Navigation](navigation.vel), [screen slots](navigation_slots.vel) |
| loom-navigation-demo | [Reader](examples/native/reader.vel), native target `loom-navigation-demo` |
| loom-navigation-tests | [History and transitions](tests.vel), [11 screen scenarios](navigation_tests.vel), [Reader checks](examples/native/main.vel) |
| loom-tree | [Retained tree](tree.vel) |
| loom-window | [Host](host.vel), [services](host_services.vel), [keeper](keeper.vel), [images](images.vel), [compute](compute.vel), [canvas](canvas.vel), [split driver](split.vel) |
| loom-window-tests | Root targets `loom-host-tests` and `loom-images-tests` |
| silkui-window-loom | [Window launcher](window_loom.vel), root target `loom-window-counter` |
| silkui-web-canvas | [Canvas launcher](wasm/canvas.vel) |
| silkui-web-dom | [DOM launcher](wasm/dom.vel) |
| loom-notes | [Notes](notes.vel), root target `loom-notes` |
| loom-mirror | [Mirror](mirror.vel), root target `loom-mirror` |
| loom-inspect | [Inspection](inspect.vel), [transport](inspector.vel), [input synthesis](synth.vel), [accessibility audit](audit.vel), [event history](event_log.vel), [session recorder](replay.vel) |
| ui-inspect-devtools | [DevTools](devtools.vel), [design editor](design.vel), [Events tab](event_rows.vel), [remote views](view_host.vel) |
| ui-devtools | [DevTools window](devtools_app.vel), root target `loom-devtools` |
| ui-inspect-devtools-tests | [Inspection](inspect_tests.vel), [transport](inspector_tests.vel), [Notes sessions](notes_debug_tests.vel), [session replay](replay_tests.vel) |
| ghostty-vt | [VT package](../ghostty_vt/README.md) |
| ui-ghostty | [Terminal model](../ghostty/README.md), [Loom adapter](ghostty.vel) |
| ui-ghostty-demo | [PTY package](../ghostty/demo), [native demo](ghostty_app.vel), root target `loom-ghostty` |
| ui-ghostty-web | [Shell](../ghostty/web), [Wasm entry](wasm/terminal.vel) |
| ui-ghostty-tests | [Model tests](../ghostty/tests.vel), [Loom tests](ghostty_tests.vel), [browser tests](wasm/terminal_tests.cjs) |
| loom-tasks | [Vel task manifest](tasks/tasks.vel), [test driver](check) and [launcher](tasks/native.sh) |

## Run the checks

Set `VEL` to a self-hosted compiler and run these commands from the
repository root. Replace `direct` with `llvm` to test that backend.
The negative fixtures run on both backends. Some upstream negative
experiments succeed with Vel's explicit scope adapters. The [fixture
runner](neg/check) checks those results and the expected compiler
diagnostics for invalid code.

```sh
sh loom/check unit-tests direct
sh loom/check check-packages direct
sh loom/check http-test direct
sh loom/check browser direct
xvfb-run -a sh loom/check native direct
sh loom/neg/check
```

`check` runs the unit and package groups serially. The unit tests include
the loopback image tests. `http-test` also starts an owned fixture process
and checks the 12 original images against their CRCs.
The browser group requires Node, Playwright and Chromium. The native
group requires X11 and Dawn. Both use the prerequisites documented in
their respective guides. The optional Ghostty builds are separate. After preparing the
[Ghostty archive](wasm/README.md#ghostty-terminal), use
`sh loom/check terminal llvm` to build and test the browser terminal.
The [task package](tasks/vel.toml) exposes the same groups via `vel task`.
Run the following examples from `loom/tasks`.

```sh
vel task setup-ci --browser --linux-gpu
vel task unit-tests llvm
vel task native http-test
vel task http-fixture
vel task native demo modules/loom/demo --release --check --cpu
vel task native navigation --cpu
vel task native devtools check
vel task native devtools todo
vel task native devtools embedded --window
vel task native devtools embedded --dock
vel task native devtools embedded --check
vel task native devtools run --connect /path/to/app.sock
vel task native devtools external --app-binary /path/to/app --app-args ...
```

`setup-ci` checks the compiler, C compiler and Python. The browser flag
checks the installed Playwright and Chromium dependencies. The Linux GPU
flag prepares the pinned Dawn library if needed. The image server binds
only to 127.0.0.1 on port 28183, serves the embedded photos and runs until
interrupted. `native http-test` starts and stops its own server, so stop
any standalone fixture before running that test.

Use `LOOM_BACKEND=llvm` or put `llvm` before the native subcommand.
The demonstration commands accept `--debug`, `--release` and
`--build-only`. The current native backend is X11. Use `xvfb-run -a`
when running the checks without an existing display. The DevTools
launcher uses a temporary private socket and supervises the application
while the tools are open. Its [Todo client](examples/native/todo_inspect.vel)
shares the example model and canvas drawing code. The [live test](tasks/inspect_tests.py)
checks the live socket connection, filters, task deletion and stable IDs
across journal restores. It also checks the [embedded panel](devtools_panel.vel)
in its own window and as a dock. The tests verify root isolation, node
lookup, click delivery, idle frame counts, screenshot dimensions, PNG
integrity, node cropping and reduction. They also edit padding, gap and
radius through the inspector and verify that reset restores the box model.

Applications using `Settings.inspect` can press F12 to open or close
the panel. Set `SILK_UI_DEVTOOLS=dock` to start docked in a retained
window, or `SILK_UI_DEVTOOLS=window` to open a separate window. This
uses an in-process channel. No socket is required. Pick selects the
next clicked element and consumes the click. Use the arrow keys to
select adjacent rows, and Escape to clear a selection. Edit padding,
gap or radius with Enter, by leaving the field, or with the arrow keys.
The Declarations view shows physical box edges in CSS pixels. Frames
tracks the latest 120 notifications and labels untimed samples. Audit
lists accessible names, contrast and focus issues where the host
provides the relevant data. Click an issue to select its node.

The native task still lacks
Wayland support and parallel package scheduling.

`xvfb-run -a sh loom/check goldens direct` first runs the DOM gallery
checks, then compares nine native scenes against the source PNGs and semantic trees
using Pillow. The native check applies the upstream per-channel tolerance
of two. From `loom/examples/native` after building the default executable,
run `python3 goldens.py --exact` to require identical decoded RGBA values
or `python3 goldens.py` to report differences only. Use an X11 server
with `-noreset` so the display survives between captures.

# Loom source and test index

The 38 manifests in [Silk Loom](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom)
map to these Vel entry points. Several upstream packages share the Vel
`modules` dependency. The Ghostty packages and example programs have
their own manifests. A mapping names where to find the behavior and
checks. See [Loom](README.md), [native examples](examples/native/README.md)
and [Wasm](wasm/README.md) for differences and unsupported features.

| Source manifest | Vel implementation or command |
| --- | --- |
| loom | [Views](mod.vel), [update loop](runtime.vel), [instances](instances.vel), [diff](diff.vel), [dispatch](dispatch.vel) |
| loom-tests | [Core test entry](tests.vel) |
| loom-dom | [Mutations](dom.vel), [events](dom_event.vel), [page](wasm/page.vel) |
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
| loom-navigation | [Navigation](navigation.vel) |
| loom-navigation-demo | [Reader](examples/native/reader.vel), native target `loom-navigation-demo` |
| loom-navigation-tests | [History and transitions](tests.vel), [Reader checks](examples/native/main.vel) |
| loom-tree | [Retained tree](tree.vel) |
| loom-window | [Host](host.vel), [services](host_services.vel), [keeper](keeper.vel), [images](images.vel), [compute](compute.vel), [canvas](canvas.vel), [split driver](split.vel) |
| loom-window-tests | Root targets `loom-host-tests` and `loom-images-tests` |
| silkui-window-loom | [Window launcher](window_loom.vel), root target `loom-window-counter` |
| silkui-web-canvas | [Canvas launcher](wasm/canvas.vel) |
| silkui-web-dom | [DOM launcher](wasm/dom.vel) |
| loom-notes | [Notes](notes.vel), root target `loom-notes` |
| loom-mirror | [Mirror](mirror.vel), root target `loom-mirror` |
| loom-inspect | [Inspection](inspect.vel), [transport](inspector.vel) |
| ui-inspect-devtools | [DevTools](devtools.vel), [design editor](design.vel) |
| ui-devtools | [DevTools window](devtools_app.vel), root target `loom-devtools` |
| ui-inspect-devtools-tests | [Inspection](inspect_tests.vel), [transport](inspector_tests.vel), [Notes sessions](notes_debug_tests.vel) |
| ghostty-vt | [VT package](../ghostty_vt/README.md) |
| ui-ghostty | [Terminal model](../ghostty/README.md), [Loom adapter](ghostty.vel) |
| ui-ghostty-demo | [PTY package](../ghostty/demo), [native demo](ghostty_app.vel), root target `loom-ghostty` |
| ui-ghostty-web | [Shell](../ghostty/web), [Wasm entry](wasm/terminal.vel) |
| ui-ghostty-tests | [Model tests](../ghostty/tests.vel), [Loom tests](ghostty_tests.vel), [browser tests](wasm/terminal_tests.cjs) |
| loom-tasks | [Test driver](check) |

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
the loopback image HTTP fixture. `http-test` runs just the image suite.
The browser group requires Node, Playwright and Chromium. The native
group requires X11 and Dawn. Both use the prerequisites documented in
their respective guides. The optional Ghostty builds are separate. After preparing the
[Ghostty archive](wasm/README.md#ghostty-terminal), use
`sh loom/check terminal llvm` to build and test the browser terminal.
The runner leaves CI setup to the caller. It does not expose a persistent
HTTP fixture process or schedule concurrent package compiles.

`xvfb-run -a sh loom/check goldens direct` first runs the DOM gallery
checks, then compares the four native scenes against the source PNGs
using Pillow. The native check currently exits with an error on differences
above the upstream per-channel tolerance of two. To measure differences
without enforcing the tolerance, run `python3 goldens.py` from
`loom/examples/native` after building the default executable.

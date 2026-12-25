# Silk modules

Ports of [the original Silk modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7) for [Silk](https://github.com/silk-lang/silk). Start with [Loom](loom/) for static HTML, [layout](layout/) for geometry or the [package example](examples/packages/) for a separate application. The [port inventory](porting/) maps every upstream Silk and npm manifest and lists the remaining work. These ports are partial.

## Quick start

Use Silk release [11707-89fe9cefcced](https://releases.silklang.org/releases.json) or newer. Silk statements end at line breaks. Keep both semicolons in classic `for` headers. The Linux x86-64 and macOS arm64 distributions include the matching standard library. The full suite needs a system SQLite 3.37+ library. See [SQLite linking](sqlite/) for consumer flags.

```sh
curl -fsSL https://raw.githubusercontent.com/silk-lang/silk/main/install.sh | sh -s -- --release 11707-89fe9cefcced
export PATH="$HOME/.silk/bin:$PATH"
silk task example > build-example.html
silk task render svg
silk task render fonts
silk task check all both
```

[The Loom example](loom/example.silk) produces a self-contained HTML page. The render tasks write `build/illustration.png` and `build/type.png`.

## Local packages

Silk’s [local package system](https://github.com/silk-lang/silk/blob/45dbae8/docs/package-build-plan.md) resolves dependencies from `silk.toml` and exposes each package through `lib.silk`. The [root facade](lib.silk) exports namespaces for the main libraries. Applications can also depend directly on the packages listed in the [root manifest](silk.toml), [gfx textures](gfx/textures/), [frame DAG](gfx/frame_dag/) and [shader graph](gfx/shader_graph/). The CRDT core, text, persistent tree, sync and storage packages share types. An in-memory editor can omit SQLite and its native link flags.

```sh
silk run --target preview
silk task packages
silk run --target loom-host-tests
silk run --target ui-host-tests
silk run --target ui-access-tests
silk run --target ui-text-tests
silk build --target ui-inspect-cli
silk build --target ui-inspect-mcp
silk plan --target site > site.json
silk compile site.json
```

The [preview](integration/preview.silk) coalesces window events into a layout pass. The [external application](examples/packages/src/main.silk) imports the root facade as `ui`, shares window types across packages, renders Markdown through Loom, round-trips gzip, decodes a PNG, parses a CSS declaration and saves and reloads a CRDT document. Its [manifest](examples/packages/silk.toml) uses relative paths. For a project next to this checkout, use the following `silk.toml`.

```toml
[package]
name = "my_app"

[dependencies]
ui = { path = "../silk-modules" }
```

Create `src/main.silk` and run `silk run` from the application directory.

```silk
import ui
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn main() -> i32 {
  var sys = SystemAllocator.new()
  var html = ui.loom.Html.make(AllocRef.from(&mut sys))
  ui.components.paragraph(&mut html, "Hello from Silk")
  if (!html.finish()) return 1
  io.println(html.markup())
  return 0
}
```

Only the bare dependency alias belongs in an import. Access the exported namespaces through that alias. Direct-file examples in each library use the checkout as their import root, except `window` and `silkjs`, which use their own directories. Direct-file compilation with `--root` bypasses manifests.

For text editing without a UI host or native terminal dependencies, use `modules = { path = "../silk-modules/silkui_edit" }` instead of the root package. The [standalone example](silkui_edit/example/main.silk) uses `import modules { edit }` and the same `edit.Editor` as the root facade.

## Optional hosts

The [native build guide](silkjs_native/) lists the pinned dependencies for
the combined JavaScript CLI. The [terminal demo](ghostty/demo/) requires
the Ghostty bridge. X11, Node, Dawn and browser integration suites have
their own prerequisites. Run `silk task ui-packages ../modules` for the
[upstream npm workspace checks](ui_js/packages/). The [application guide](ui_js/app/) covers the starter projects and watch mode. These optional tests
are separate from the offline suite.

## Libraries

| Directory | Coverage |
|---|---|
| [layout](layout/) | Block, flexbox, grid, sticky positioning, intrinsic measurement, line breaking and cached reflow |
| [fonts](fonts/) | Parsing, shaping, variable fonts, fallback, persistent font index, discovery, TrueType, CFF/CFF2, color glyphs, raster and line caches |
| [font_sets](fonts/int_set/) | Paged integer sets, range iteration and compact Fontations sparse set encoding |
| [font_types](fonts/types/) | Big-endian font scalars, typed offsets, tags, fixed-point values and formatting |
| [webfonts](webfonts/) | WOFF, WOFF2, SFNT and CSS font faces |
| [web_url](web_url/) | URL parsing, relative resolution, IDNA, percent encoding and file paths shared by SVG and SilkJS |
| [svg](svg/) | Static SVG, transforms, curves, paint, nested viewports, clipping, masks, filters, patterns, embedded images, text layout and CPU rasterization |
| [loom](loom/) | HTML, components, navigation, controls, subscriptions, DOM hydration and updates, nested instances, event routing, window hosts, mirror, inspection, L0, Notes and DevTools |
| [silkui](silkui/) | Headless tree, focus, keyboard and pointer interaction, event propagation, editing, transport, workers, virtual lists and [text rendering](silkui/TEXT.md) |
| [window](window/) | Headless window, frame scheduling, input, menus, clipboard, dialogs, retained canvas layers and an optional Linux X11 host with selection transfers and input methods |
| [accesskit](accesskit/), [screen_reader](screen_reader/) | Accessibility schema, consumer updates, navigation, speech, tree actions and [Linux AT-SPI](accesskit/unix/) |
| [dbus](dbus/) | D-Bus messages, streaming parser, Unix sockets and session bus communication |
| [ui_inspect](ui_inspect/), [ui_inspect_server](ui_inspect_server/) | Query filters, JSON replies, subscriptions and nonblocking memory, TCP and Unix socket transports, CLI and MCP tools |
| [ui_assets](ui_assets/) | Embedded fonts, icons and images with extraction and regeneration tasks |
| [sprites](sprites/) | Icons, mask and color caches, PNG and JPEG storage and atlas upload queues |
| [tailwind](tailwind/) | Offline utility generation and a pinned CLI downloader, builder and watcher |
| [css_scan](css_scan/) | CSS numbers, identifiers and component scanning |
| [css_syntax](css_syntax/) | Streaming declarations, stylesheet rules and nested blocks |
| [css_properties](css_properties/) | Property catalog, keywords and allocation-free shorthand expansion |
| [layout_style](layout_style/) | Computed box styles, dimensions, tracks and geometry |
| [css](css/) | Selectors, cascade layers, media queries, variables, CSSOM, Typed OM, colors, lengths, math and layout conversion |
| [graphics](graphics/) | Geometry, compositing, blending, filters, PNG encoding, texture atlas management, UI scenes, editor and [native renderer](graphics/ui_renderer/) |
| [codec](codec/), [sRGB decoding](image_codec/), [RGBA](rgba_image/), [PNG](png_codec/) and [JPEG](jpeg/) | PNG, Adam7, APNG first frames, sequential and progressive JPEG, EXIF orientation and ICC conversion |
| [compression](compression/) | DEFLATE, zlib, gzip, Brotli, Zstandard, CRC-32 and Adler-32 |
| [native_compression](native_compression/) | Streaming zlib, gzip, raw DEFLATE, Brotli and Zstandard, dictionaries and background jobs |
| [gpu](gpu/) | Dawn WebGPU, X11 surfaces, readback, compute, indexed rendering and streaming passes |
| [gfx3d](gfx3d/) | Scenes in 3D for pictures, films, tools and games: materials, lights, sky, fog, reflections, timelines and PNG export |
| [gfx](gfx/) | Math, transforms, projections, retained scenes and sprites, bounds, culling, BVH picking, glTF loading, animation, CPU skinning, [SK3D engine](gfx/engine/) and [canvas bridge](gfx/ui_bridge/) |
| [gfx_gpu](gfx_gpu/) | Generation-checked handles, staging memory and padded RGBA readback |
| [motion_export](motion_export/) | Frame timing, linear-light shutter blending, PNG export and pixel comparisons |
| [motion](motion/) | Keyframe tracks, easing, analytic springs, FLIP, path trimming and OKLCH interpolation |
| [markdown](markdown/) | Block iterator, highlighted code, excerpts and rendering through Loom |
| [ecs](ecs/) | Entities made of components: queries, a tree, states, messages, waiting changes and saving as JSON |
| [game](game/) | A game engine over gfx3d, physics, audio, nav, scenery and hud: walkers, cars, guards who find their way, cameras, input, saving, and games that agents can play by a script |
| [hud](hud/) | Text, bars, panels and buttons on top of any picture, as plain rectangles and a texture of letters |
| [gamepad](gamepad/) | Buttons, sticks and triggers of gamepads on Linux |
| [audio](audio/) | Mixer with 3D sound and rooms, sounds made from a description, tunes written as text, WAV files and sound cards |
| [physics](physics/) | Rigid bodies, joints, queries, characters, cars, ragdolls, cloth, ropes, jelly, water and wind, on several threads with exact replays |
| [nav](nav/) | Ways over ground with storeys, stairs and obstacles, flows to a shared goal, and crowds |
| [polygon](polygon/) | Closed outlines with holes and crossings, cut into triangles |
| [lettering](lettering/) | Text from any font and SVG pictures as solid 3D shapes |
| [loom3d](loom3d/) | Loom views over a gfx3d scene, or on things inside it |
| [scenery](scenery/) | Generated land worn by rain, trees, rocks, grass and flowers, and places to put them |
| [crdt](crdt/) | Lamport clocks, causal graphs, encoding and replicated add-wins maps |
| [crdt_btree](crdt_btree/) | Persistent B+ tree with shared roots, summaries and seeks |
| [crdt_text](crdt_text/) | YATA text, tombstones, stable carets, rich formatting and snapshots |
| [crdt_sync](crdt_sync/) | Document history, replication, in-memory server and TCP transport |
| [sqlite](sqlite/) | Bindings, prepared statements, transactions and callbacks |
| [sqlite_store](sqlite_store/) | Delta log, snapshots, replay and persistent document server |
| [silkjs](silkjs/) | Lexing, syntax trees, bytecode, interpreter, synchronous modules, source positions and PC2LINE debug tables |
| [ui_js](ui_js/) | JavaScript UI, [Canvas 2D](ui_js/canvas/), [embedded windows](ui_js/window/), [GPU](ui_js/gpu/), [Node](ui_js/node/), [application hosts](ui_js/app/), [WebAssembly](ui_js/web/) and [npm examples](ui_js/packages/) |
| [silkjs_runtime](silkjs_runtime/) | CLI, modules, timers, buffers, filesystem, package commands and optional [TypeScript loading](silkjs_amaro/) |
| [silkjs_native](silkjs_native/) | Optional combined runtime with [llhttp](silkjs_llhttp/), [HTTP/2](silkjs_http2/), [crypto](silkjs_openssl/) and [WebAssembly](silkjs_wamr/) |
| [ghostty_vt](ghostty_vt/), [ghostty](ghostty/) | Terminal emulation and [PTY demo](ghostty/demo/) |
| [loom/examples](loom/examples/) | Counter, gallery, showcase, Todo and [native X11 rendering](loom/examples/native/) |
| [graphics/gpu_scene](graphics/gpu_scene/), [svg/gpu](svg/gpu/), [gfx/svg](gfx/svg/) | GPU scene recording, SVG rendering and texture integration |
| [fonts/wasm](fonts/wasm/), [svg/wasm](svg/wasm/), [gfx/wasm](gfx/wasm/) | Standalone Wasm guests with Node tests |
| [silkjs_sqlite](silkjs_sqlite/) | Optional SQLite runtime for SilkJS |
| [silkjs_pm](silkjs_pm/) | Manifest parsing, SemVer, registry cache, peer resolution, lockfiles, integrity and staged installation |

The [integration test](integration/tests.silk) connects CSS, font shaping and flex layout. A viewport change wraps the same shaped run without reshaping.

## Tests and performance

See [verification results](porting/VERIFICATION.md) for the test matrix, browser differences and remaining performance gaps.

```sh
silk task --list
silk task inventory ../modules > sources.csv
silk task check all both
silk task optimized all both
silk task bench fonts both
silk task timings svg both > timings.csv
```

`check` uses `-O0` and `optimized` uses `-O3`. Select a library or `all`, then `direct` (default), `llvm` or `both`. Use `silk task packages` separately to run seventeen package projects on both backends. The [X11 tests](window/X11.md), [native WebGPU](gpu/), [streaming and background compression](native_compression/), [D-Bus daemon example](dbus/), [HTTPS adapter](silkjs_pm/network/) and [JavaScript differential tests](silkjs/differential.sh) have additional requirements. The base suite does not download Dawn or require a display.

`bench` runs optimized benchmarks. `timings` measures fresh and unchanged builds. Workloads include `layout`, `fonts`, `svg`, `loom`, `graphics`, `css`, `webfonts`, `crdt_text`, `crdt_sync`, `sqlite_store`, `silkui` and `silkjs`. See [results and methodology](benchmarks/) and the [JPEG comparison](codec/JPEG.md). The [differential suite](benchmarks/differential/) measures every subsystem against the Silk originals; its [results table](benchmarks/differential/RESULTS.md) is the performance half of the parity goal.

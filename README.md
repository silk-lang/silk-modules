# Vel modules

Ports of [Silk modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7) for [Vel](https://github.com/silk-lang/vel). Start with [Loom](loom/) for static HTML, [layout](layout/) for geometry or the [package example](examples/packages/) for a separate application. The [port inventory](porting/) maps every upstream Silk and npm manifest and lists the remaining work. These ports are partial.

## Quick start

On Linux x86-64, release 359 includes the Unicode, color and compression libraries needed by the tests. The full suite needs a system SQLite 3.37+ library. See [SQLite linking](sqlite/) for consumer flags.

```sh
curl -fsSL https://releases.silklang.org/install.sh | sh -s -- --release 359-4ffc44502c07
export PATH="$HOME/.vel/bin:$PATH"
vel task example > build-example.html
vel task render svg
vel task render fonts
vel task check all both
```

[The Loom example](loom/example.vel) produces a self-contained HTML page. The render tasks write `build/illustration.png` and `build/type.png`.

## Local packages

Vel’s [local package system](https://github.com/silk-lang/vel/blob/4ffc44502c07b5ca75517ee9fde735339448f785/docs/package-build-plan.md) resolves dependencies from `vel.toml` and exposes each package through `lib.vel`. The [root facade](lib.vel) exports namespaces for the main libraries. [window](window/), [compression](compression/), [crdt_btree](crdt_btree/), [silkjs](silkjs/) and [silkjs_pm](silkjs_pm/) also have independent manifests. Unused dependencies stay out of the selected build.

**Compiler requirement.** The self-hosted binary distributed in release 359 runs the direct-file tasks above. At this revision only Vel’s Silk-built compiler resolves path dependencies. Build that compiler with [Silk](https://github.com/silk-lang/silk) installed. From the checkout root on Linux, use the matching standard library as follows.

```sh
git clone https://github.com/silk-lang/vel.git build/vel-src
git -C build/vel-src checkout --detach 4ffc44502c07b5ca75517ee9fde735339448f785
(cd build/vel-src/compiler && silk use && silk build --release --out ../build/stage0)
mkdir -p build/packages/bin build/packages/lib/vel
cp build/vel-src/build/stage0/vel build/packages/bin/vel
ln -sfn "$PWD/build/vel-src/stdlib" build/packages/lib/vel/stdlib
export PATH="$PWD/build/packages/bin:$PATH"
vel run --target preview
vel task packages
```

The [preview](integration/preview.vel) coalesces window events into a layout pass. The [external application](examples/packages/src/main.vel) imports the root facade as `ui`, shares window types across packages, renders Markdown through Loom, round-trips gzip and decodes a PNG. Its [manifest](examples/packages/vel.toml) uses relative paths. For a project next to this checkout, use the following `vel.toml`.

```toml
[package]
name = "my_app"

[dependencies]
ui = { path = "../vel-modules" }
```

Create `src/main.vel` and run `vel run` from the application directory.

```vel
import ui
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn main() -> i32 {
  sys := SystemAllocator.new();
  html := ui.loom.Html.make(AllocRef.from(&mut sys));
  ui.components.paragraph(&mut html, "Hello from Vel");
  if (!html.finish()) return 1;
  io.println(html.markup());
  return 0;
}
```

Only the bare dependency alias belongs in an import. Access the exported namespaces through that alias. Direct-file examples in each library use the checkout as their import root, except `window` and `silkjs`, which use their own directories. Direct-file compilation with `--root` bypasses manifests.

## Libraries

| Directory | Coverage |
|---|---|
| [layout](layout/) | Block, flexbox, grid, sticky positioning, intrinsic measurement, line breaking and cached reflow |
| [fonts](fonts/) | Parsing, shaping, variable fonts, fallback, discovery, TrueType, CFF/CFF2, color glyphs, raster and line caches |
| [webfonts](webfonts/) | WOFF, WOFF2, SFNT and CSS font faces |
| [svg](svg/) | Static SVG, transforms, curves, paint, nested viewports, clipping, masks, filters and CPU rasterization |
| [loom](loom/) | HTML, components, navigation, controls, subscriptions, host-driven updates, event routing and reconciliation |
| [silkui](silkui/) | Headless tree, focus, keyboard and pointer interaction, event propagation and virtual lists |
| [window](window/) | Headless window, frame scheduling, input, menus, clipboard, dialogs and shell state |
| [sprites](sprites/) | Icons, mask and color caches, PNG and JPEG storage and atlas upload queues |
| [tailwind](tailwind/) | Offline utility generation and a pinned CLI downloader, builder and watcher |
| [css](css/) | Selectors, cascade layers, media queries, variables, colors, lengths, math and layout conversion |
| [graphics](graphics/) | Geometry, compositing, blending, filters, PNG encoding and texture atlas management |
| [codec](codec/) | PNG, Adam7, APNG first frames, sequential and progressive JPEG, EXIF orientation and ICC conversion |
| [compression](compression/) | DEFLATE, zlib, gzip, Brotli, Zstandard, CRC-32 and Adler-32 |
| [gfx](gfx/) | Math, transforms, projections, retained scenes and sprites, bounds, culling and BVH picking |
| [motion](motion/) | Keyframe tracks, easing, analytic springs, FLIP, path trimming and OKLCH interpolation |
| [markdown](markdown/) | Block iterator, highlighted code, excerpts and rendering through Loom |
| [crdt](crdt/) | Lamport clocks, causal graphs, encoding and replicated add-wins maps |
| [crdt_btree](crdt_btree/) | Persistent B+ tree with shared roots, summaries and seeks |
| [crdt_text](crdt_text/) | YATA text, tombstones, stable carets, rich formatting and snapshots |
| [crdt_sync](crdt_sync/) | Document history, replication, in-memory server and TCP transport |
| [sqlite](sqlite/) | Bindings, prepared statements, transactions and callbacks |
| [sqlite_store](sqlite_store/) | Delta log, snapshots, replay and persistent document server |
| [silkjs](silkjs/) | Source positions, PC2LINE debug tables, source directives and QuickJS extended UTF-8 |
| [silkjs_pm](silkjs_pm/) | Manifest parsing, registry metadata, SemVer and offline dependency resolution |

The [integration test](integration/tests.vel) connects CSS, font shaping and flex layout. A viewport change wraps the same shaped run without reshaping.

## Tests and performance

```sh
vel task --list
vel task check all both
vel task optimized all both
vel task bench fonts both
vel task timings svg both > timings.csv
```

`check` uses `-O0` and `optimized` uses `-O3`. Select a library or `all`, then `direct` (default), `llvm` or `both`. Use `vel task packages` separately with the package compiler.

`bench` runs optimized benchmarks. `timings` measures fresh and unchanged builds. Workloads include `layout`, `fonts`, `svg`, `loom`, `graphics`, `css`, `webfonts`, `crdt_text` and `silkui`. See [results and methodology](benchmarks/) and the [JPEG comparison](codec/JPEG.md).

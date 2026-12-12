# Vel modules

Selected ports of [Silk modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7) for [Vel](https://github.com/silk-lang/vel). Start with [Loom](loom/) for static HTML or [layout](layout/) for measured UI geometry. Each library links to runnable examples or tests and describes the limits of its port.

## Quick start

Run from this checkout on Linux x86-64. The pinned compiler can build the Loom example with its bundled standard library.

```sh
curl -fsSL https://releases.silklang.org/install.sh | sh -s -- --release 72-275ca8f85268
export PATH="$HOME/.vel/bin:$PATH"
vel task example > build-example.html
vel task render svg
```

Font shaping needs the Unicode modules merged after release 72. Use a Vel build with its matching recent standard library, or pair release 72 with the tested standard library in a local directory. This also applies to the integration, webfont and full test suites.

```sh
git clone https://github.com/silk-lang/vel.git build/vel-src
git -C build/vel-src checkout --detach 38ee01663b1184fbc369aef614c7be801a606ff3
mkdir -p build/font-tools/bin build/font-tools/lib/vel
cp -L "$(command -v vel)" build/font-tools/bin/vel
ln -s "$PWD/build/vel-src/stdlib" build/font-tools/lib/vel/stdlib
export PATH="$PWD/build/font-tools/bin:$PATH"
vel task render fonts
```

[The Loom example](loom/example.vel) produces a self-contained HTML page with navigation, native disclosure controls, SVG, a code block and a light/dark theme. It works as a local file. The SVG renderer writes `build/illustration.png` and the font renderer writes `build/type.png`.

## Libraries

| Import | Coverage |
|---|---|
| [layout](layout/) | Block, flexbox, grid, positioning, intrinsic measurements, line breaking and cached reflow |
| [fonts](fonts/) | SFNT and TTC parsing, OpenType and AAT shaping, complex scripts, variable fonts, face selection, fallback and TrueType outlines |
| [webfonts](webfonts/) | WOFF 1.0, SFNT pass-through and CSS `@font-face` rules |
| [svg](svg/) | Static SVG, transforms, curves, fills, strokes, gradients, CSS and CPU rasterization |
| [loom](loom/) | Static HTML, components, navigation, controls, theme and keyed child reconciliation |
| [sprites](sprites/) | Loom icons, mask and color caches, PNG image storage and atlas upload queues |
| [tailwind](tailwind/) | Offline utility CSS generation and an optional pinned Tailwind CLI runner |
| [css](css/) | Selectors, cascade, media queries, colors, lengths, calc and layout style conversion |
| [graphics](graphics/) | Geometry, compositing, filters, PNG encoding and texture atlas management |
| [codec](codec/) | PNG decoding, Adam7, APNG first frames and color metadata |
| [compression](compression/) | DEFLATE, zlib, gzip, CRC-32 and Adler-32 |
| [gfx](gfx/) | Vectors, quaternions, matrices, transforms, projections, bounds and picking |
| [motion](motion/) | Keyframe tracks, easing, analytic springs and FLIP layout transitions |
| [markdown](markdown/) | Borrowed block iterator and Markdown fragment rendering through Loom |
| [crdt](crdt/) | Lamport clocks, causal graphs, encoding and replicated add-wins maps |
| [crdt_text](crdt_text/) | YATA collaborative text, tombstones, stable carets and snapshots |
| [sqlite](sqlite/) | SQLite bindings, prepared statements and transactions |
| [sqlite_store](sqlite_store/) | Delta log, snapshots and text replay using the Silk CRDT store schema |

The [integration test](integration/tests.vel) connects CSS, font shaping and flex layout. A viewport change wraps the same shaped run without reshaping.

## Using the modules from another project

Vel supports imports under one root. Until workspace dependencies are available, link only the library directories you need into your own import root. Keep the imports in your code unchanged when replacing these links with workspace dependencies later. For example, from a clean application directory next to a `vel-modules` checkout, run the following.

```sh
ln -s ../vel-modules/loom loom
cp ../vel-modules/loom/example.vel main.vel
vel --root "$PWD" -o site main.vel
./site > index.html
```

Use an absolute root with the pinned compiler. For Markdown, link both `markdown` and `loom`. For SVG, link `svg`, `graphics` and `css`. Some bridges have extra imports, such as `layout.shaping` using `fonts`. Vel follows reachable imports, so you can also keep the libraries together and build from this checkout with `vel --root "$PWD" -o app path/to/main.vel`.

## Tests and performance

```sh
vel task --list
vel task check all both
vel task optimized layout both
vel task bench fonts both
vel task timings svg both > timings.csv
```

`check` runs tests at `-O0` and `optimized` at `-O3`. Select a library or `all`, then `direct` (default), `llvm` or `both`. The full suite needs a system SQLite 3.37+ library. Individual non-SQLite tests work without it. See [SQLite linking](sqlite/) for consumer flags.

`bench` runs the optimized benchmarks. `timings` measures fresh and unchanged builds of the benchmark programs. The available workloads are `layout`, `fonts`, `svg`, `loom`, `graphics`, `css` and `webfonts`. See the [results and methodology](benchmarks/) for both backends.

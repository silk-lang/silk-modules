# Silk to Vel port inventory

[The catalog](catalog.csv) indexes **264 Silk and 28 npm manifests** in [silk-lang/modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7). It includes nested packages omitted by the top-level workspace, notably `lib/gfx`, the negative Loom fixtures and browser packages. Paths are relative to that commit. The comparison started at [vel-modules 87ca37a](https://github.com/silk-lang/vel-modules/tree/87ca37a309786aead07ea3e0c011d6083ae8602d).

| Coverage | Manifests | Meaning |
|---|---:|---|
| partial | 292 | A corresponding feature or test workload exists in the listed Vel directories. Public API, fixture and performance parity still require verification. |
| open | 0 | No corresponding implementation was located. |
| unmatched | 0 | A support, automation or documentation target has no individual Vel counterpart. Some checks are folded into module tests. |

Counts refer to manifests. A single package can include both an entire runtime and hundreds of internal modules. Conversely a test fixture can have a manifest of its own. The catalog does not measure percentage completion. The following list groups work by feature, including missing behavior inside partial packages. Each linked directory describes its tested subset and limits.

## Finding the next port

All 4,094 named Silk tests have [reviewed Vel checks](TESTS.md). Those
tests occur under 72 of the 292 manifests. The other 220 include packages
covered indirectly, JavaScript fixtures, examples and build tools. Use the
subsystem notes and exported declarations to look for untested behavior.
The **Review unmapped tests** filter should be empty for the pinned revision.
It can identify new tests when the source revision changes.

The optional `--backlog` export produces one CSV row per manifest. It keeps
name candidates and reviewed test mappings separate. The notes describe
the subsystem as a whole. Each row has a pinned source path and Vel
directories for investigating the individual package.

## Remaining work by subsystem

| Silk sources | Current Vel coverage | Remaining work |
|---|---|---|
| `lib/crdt` | [Causal graph and maps](../crdt/), [persistent tree](../crdt_btree/), [text and rich formatting](../crdt_text/), [sync](../crdt_sync/), [store](../sqlite_store/) | The server, persistent text and SQLite storage pass bidirectional delta and restart checks. Both implementations retain tombstones so later insertions can refer to them. See [shared-document timings](VERIFICATION.md). |
| `lib/sqlite` | [Bindings, statements, transactions and callbacks](../sqlite/) | [Pinned SQLite](../sqlite/pinned/) passes Linux checks. Linux passes all 20 documented compile options. Windows x64 and macOS x64 and arm64 compatibility runners cross-link. Their on-device behavior still needs verification. |
| `lib/css` | [Parsing, selectors, cascade, layers, variables](../css/), [property catalog and written values](../css_properties/) and [box layout](../layout/) | Extend the [CSSOM](../css/cssom.vel) and [Typed OM](../css/typed_om.vel) subsets, selector and property grammar, nested rules, imports and at-rules. Cross-space interpolation preserves missing components across the 675 tested color-space and channel combinations. The [layout harness](../layout/harness/) lists geometry differences. Complete inline formatting, bidi, mixed writing modes, floats, tables, multicolumn layout, fragmentation, remaining grid placement cases, additional subgrid combinations and remaining scrollport edge cases. The grid suite exercises 107 upstream fixtures. The harness matches 710 of 710 Silk and 303 of 317 default browser cases (24 with experimental Grid Lanes enabled) including uniform vertical and sideways writing modes. With the upstream font settings the browser count rises to 316 of 317. For an identical grid fixture, Silk expects x = 120 and Chromium expects x = 100. The engine follows Silk. Run full style and layout fixture suites. |
| `lib/fonts` | [Character maps](../fonts/cmap.vel), [font types](../fonts/types/), [integer sets](../fonts/int_set/), [font loading, shaping, outlines, color glyphs, caching and discovery](../fonts/), [WOFF and WOFF2](../webfonts/), [HarfRust Wasm](../fonts/wasm/) | Windows discovery cross-links and COLR uses transformed paint bounds. Upstream hinting is disabled. Review generated table access, remaining PostScript operators and COLR paints, platform-specific fallback beyond the portable index, native HTTP adapter and live-service checks for [injected font requests](../webfonts/fetch.vel), full Wasm bindings, upstream tools and variation models beyond 64 axes. |
| `lib/graphics` | [Geometry, atlas, blending, filters, retained UI scene and editor](../graphics/), [WebGPU UI renderer](../graphics/ui_renderer/), [browser renderer](../graphics/ui_renderer/browser/), [GPU scenes](../graphics/gpu_scene/), [Color management and orientation](../image_codec/), [RGBA images](../rgba_image/), [PNG](../png_codec/) and [JPEG](../jpeg/) | The [vector tests](../graphics/tests.vel) include checks for 177 named upstream tests, including [paint](../graphics/paint.vel), [stroke](../graphics/stroke_projective.vel), [rasterization](../graphics/strips.vel) and [filters](../graphics/filter.vel). The [retained scene](../graphics/scene_tests.vel) and [path cache](../graphics/path_cache.vel) cover 32 source tests. The [atlas checks](../graphics/atlas_tests.vel) cover 16 cases. The six [geometry suites](../graphics/geometry_tests.vel) cover 67 upstream tests. Remaining work includes GPU scene feature coverage, full UI renderer and browser host, completing vector rasterization, stroking and the filter pipeline. [Codec checks by source file](../codec/UPSTREAM.md). Remaining JPEG and profile limitations are in [JPEG](../codec/JPEG.md) and [color management](../codec/COLOR.md). |
| `lib/svg` | [URL parsing and IDNA](../web_url/), [static paths, text, styling, clipping, masks, compositing and CPU rasterization](../svg/), [animation](../svg/animation.vel), [GPU](../svg/gpu/) and [Wasm](../svg/wasm/) | Text layout and painting edge cases, external images, remaining pattern cases, markers, further animation semantics, complete clip/mask/filter semantics, remaining XML cases outside the [1,899 selected tests](../svg/xml_conformance/), external resources and CPU fallback reduction in the GPU renderer. Extend exact fixture comparisons beyond the covered cases. |
| `lib/gfx` | [Math and animation tracks](../gfx_math/), [retained scenes, animation mixer, sprite stage and picking](../gfx_scene/), [slot maps and readback](../gfx_gpu/), [views and render graph](../gfx_render/), [offline frame export](../motion_export/), [motion and trim paths](../motion/), [SK3D engine](../gfx/engine/), [canvas bridge](../gfx/ui_bridge/) and [text and path extrusion](../gfx/extrude/), [SVG textures](../gfx/svg/) [Wasm reactors](../gfx/wasm/) and [npm packages](../gfx/packages/) | Extend glTF and GLB loading to sparse and compressed geometry. Extend the [indexed renderer](../gfx/renderer.vel), animation mixing, lighting and materials. Finish shader and render graph execution, advanced engine features, cross-device textures, SVG document extrusion, browser/Wasm and npm bindings. |
| `lib/native` | [Headless windows, X11 input, IME, clipboard, incoming file drops including incremental transfers, cursors and canvas layers](../window/), [Dawn WebGPU and X11 surfaces](../gpu/), [Metal bindings](../gpu/metal/) and [window bridge](../window/bridge/) | X11 window drags, IME, Wayland, clipboard and portal dialogs have Linux checks. Verify Win32 and AppKit adapters on their native desktops, including accessibility and GPU surface sharing. The upstream Linux host does not initiate file drags. |
| `loom` | [Typed service scopes, HTML, DOM mutation and hydration, nested components, mixed registries and event propagation, navigation, routing, tree and window hosts, mirror, inspection, L0, Notes and DevTools](../loom/), [Markdown](../markdown/), [examples](../loom/examples/), [Wasm, DOM and Canvas](../loom/wasm/) and [Ghostty](../ghostty/) | The service scheduler and inspector replay have executable checks. Validate remaining view conversions, terminal platform coverage, native DevTools behavior and negative compilation fixtures. |
| `silk-ui` | [Multi-root trees, navigation, editing, X11 text and rich clipboard, worker pools, RPC, input, CPU painting, accessibility snapshots and virtual lists](../silkui/), [assets](../ui_assets/), [sprites](../sprites/), [Tailwind](../tailwind/), [AccessKit](../accesskit/), [Linux AT-SPI](../accesskit/unix/), [AppKit and UI Automation](../accesskit/desktop/), [screen reader](../screen_reader/), [D-Bus](../dbus/), [inspection, CLI and MCP](../ui_inspect_server/), [text](../silkui/TEXT.md), [JavaScript UI](../ui_js/), [Node](../ui_js/node/), [Canvas 2D](../ui_js/canvas/), [WebGPU](../ui_js/gpu/) [npm workspaces](../ui_js/packages/), [application launcher](../ui_js/app/) and [browser host](../ui_js/web/) and [headless WebView](../ui_webview/) | Full protocol, styling, text service, compositor and input hosts. Browser, native, WebView and JS bridges, lock-free transport, native accessibility adapters, assistive text ranges, inspector host command coverage, legacy SILKCSS compatibility, Vite development server and remaining integrations, docs apps and benchmark harnesses. |
| `silkjs` | [Lexer, syntax trees, lexical scopes, source indexes, PC2LINE, bytecode, Date, Object and Reflect operations, primitive boxes, synchronous module graphs and interpreter](../silkjs/), [package resolution, lockfiles and install](../silkjs_pm/), [complete-buffer codecs](../compression/), [streams and background jobs](../native_compression/), [SQLite](../silkjs_sqlite/), [CLI, buffers and event loop](../silkjs_runtime/), [URL and query strings](../silkjs_url/), [Blob, File and object URLs](../silkjs_blob/), [structured clone and local messaging](../silkjs_clone/), [Test262 runner](../silkjs_test262/), [zlib](../silkjs_zlib/), [HTTP parsers, OpenSSL and WebAssembly](../silkjs_native/) [TypeScript loading](../silkjs_amaro/), [in-process inspector](../silkjs_inspector/), [HTTP/1](../silkjs_http/) and [Vel crypto](../silkjs_crypto/), [Vel HTTP/2](../silkjs_h2/) and [TLS](../silkjs_tls/), [Node-API](../silkjs_napi/), [Wasm guests](../silkjs_wasm/) and [embedded hosts](../silkjs_runtime/smoke/) | Complete parser and VM semantics, ownership and GC, standard objects, asynchronous jobs, inheritance, internationalization and regex. Complete Node and web APIs, inspector, N-API, database coverage, HTTP sockets, TLS, crypto, WASI and streaming Wasm. Background execution of compression callbacks, stream backpressure, full WHATWG URL behavior and Windows file URLs. Parallel acquisition, incremental install, lifecycle scripts and nested peer contexts. Extend Test262 beyond the verified runner scenarios, including agents and realms. Complete the compatibility and performance harnesses. |
| Root, `bench` and cross-package tooling | [Tasks](../tasks.vel), [integration checks](../integration/), [benchmarks](../benchmarks/) | Workspace-wide build planning, CI, packaging and cross-platform tests, [WASI comparisons](../silkjs_wasi_bench/), full differential engine, UI, rendering and workload benchmarks. |

## How to verify

Compare a change with the source path and fixture definitions at the pinned revision. Exercise both Vel backends at debug and optimized settings, and use an external package consumer for facade changes. Record the input, output check, compiler, host, optimization and repetitions for a performance claim. The [runtime comparison](../benchmarks/cpu-13ac8dd.csv) covers the original seven Vel benchmark executables. [JPEG](../codec/JPEG.md) separately compares against Silk. Neither covers whole applications.

Run `vel task inventory ../modules > sources.csv` from the Vel modules checkout. This checks for missing, stale and duplicate catalog entries and lists all tracked Silk files under their nearest enclosing Silk manifest. The path argument is a Git checkout. At the pinned revision this produces 3,226 rows. The enclosing packages account for 3,226 files under partial manifests, 0 under open manifests and 0 under unmatched support targets. A file in a partial package still needs individual review. The output repeats the manifest status so it can be filtered without implying that each function has a Vel equivalent.

To refresh the inventory, list all tracked manifests with `git -C ../modules ls-files '*silk.toml' '*package.json'`, reconcile each path with the catalog, and review the public exports and upstream test targets before changing coverage. The `vel_directories` field uses space-separated paths from the Vel checkout. Examples, tests and tool manifests are retained to make missed fixtures visible.

## Reviewing individual declarations

The [test inventory](TESTS.md) adds a separate view of 4,094 named Silk tests across 72 manifests, with links to the source and candidate Vel test suites.

Run `python3 porting/declarations.py ../modules < sources.csv > declarations.csv` after generating the inventory. This lists 46,061 declaration lines in the pinned source and the locations of same-kind, same-name declarations in the mapped Vel directories. Each row gives the source path and line so a reviewer can check argument types, receiver, behavior and tests. Empty locations are a useful starting point for investigating gaps.

The index scans lines beginning with public or C export declarations, including methods, type aliases and constants. It omits fields and imports and can miss declarations split across lines or written inline. It does not evaluate conditional compilation, resolve reexports or distinguish methods with the same name on different types. Renamed or consolidated APIs can have an empty result. A matching name alone gives no evidence about API compatibility, performance or completeness.

Generate an offline searchable report with `python3 porting/dashboard.py sources.csv declarations.csv inventory.html`. The report groups source paths by package type and can filter to declarations without same-name candidates.

## Workspace checks

`vel task ci-plan --base REF` compares the merge base with HEAD. It selects jobs for changed directories and their transitive dependents using tracked Vel package manifests. Pass `--github-output FILE` to append the nine upstream output keys. Omitting the base selects every job. File changes outside package roots use directory rules, so implicit dependencies on generated assets still require review.

`vel task format --check` checks tracked Vel sources. Omitting `--check` formats them in place. `python3 porting/check_workspace.py` tests both modes, renamed files and dependency selection in a temporary Git repository. The test accepts an absolute compiler path in `VEL`.

## Native sources, scripts and assets

The pinned tree also contains 5,614 entries outside the 3,226 Silk files. [The companion index](companions.py) reads both Git trees at HEAD. It includes all 292 manifests and the two pinned font submodules. It lists each submodule revision once and does not expand its contents. Run the comparison after committing changes to either tree.

```sh
mkdir -p build
vel task inventory ../modules >build/final-inventory.csv
python3 porting/declarations.py ../modules <build/final-inventory.csv >build/silk-declarations.csv
python3 porting/test_cases.py ../modules <build/final-inventory.csv >build/silk-tests.csv
python3 porting/companions.py ../modules >build/silk-companions.csv
python3 porting/dashboard.py build/final-inventory.csv build/silk-declarations.csv \
  build/inventory.html --tests build/silk-tests.csv --companions build/silk-companions.csv \
  --backlog build/silk-package-backlog.csv
```

In **Other tracked files**, filter by file type or content and search by path, package or Git object ID. A byte match can be a vendored asset, test input, third-party dependency or empty file. An absent match can be a translation or a generated fixture. Check native bindings, shaders, scripts, assets and build inputs against their consumers before deciding whether to copy, replace or retire a file. Categories use extensions and names. Each entry belongs to its nearest catalog manifest, preferring Silk for siblings of a Silk and npm manifest in the same directory.

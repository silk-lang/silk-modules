# Silk to Vel port inventory

[The catalog](catalog.csv) indexes **264 Silk and 28 npm manifests** in [silk-lang/modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7). It includes nested packages omitted by the top-level workspace, notably `lib/gfx`, the negative Loom fixtures and browser packages. Paths are relative to that commit. The comparison started at [vel-modules 87ca37a](https://github.com/silk-lang/vel-modules/tree/87ca37a309786aead07ea3e0c011d6083ae8602d).

| Coverage | Manifests | Meaning |
|---|---:|---|
| partial | 54 | A corresponding feature or test workload exists in the listed Vel directories. Public API, fixture and performance parity still require verification. |
| open | 114 | No corresponding implementation was located. Includes npm manifests for example apps and fixtures. |
| unmatched | 124 | A support, automation or documentation target has no individual Vel counterpart. Some checks are folded into module tests. |

Counts refer to manifests. A single package can include both an entire runtime and hundreds of internal modules. Conversely a test fixture can have a manifest of its own. The catalog does not measure percentage completion. The following list groups work by feature, including missing behavior inside partial packages. Each linked directory describes its tested subset and limits.

## Remaining work by subsystem

| Silk sources | Current Vel coverage | Remaining work |
|---|---|---|
| `lib/crdt` | [Causal graph and maps](../crdt/), [persistent tree](../crdt_btree/), [text and rich formatting](../crdt_text/), [sync](../crdt_sync/), [store](../sqlite_store/) | Integrate the persistent tree into text and retain historical roots. Complete object lifecycle, memory store abstraction, snapshot policy, garbage collection, server and storage conformance and contention benchmarks. |
| `lib/sqlite` | [Bindings, statements, transactions and callbacks](../sqlite/) | Pinned bundled SQLite provisioning, Windows support and verification across optional SQLite build features. |
| `lib/css` | [Parsing, selectors, cascade, layers, variables](../css/) and [box layout](../layout/) | CSSOM and Typed OM, selector and property grammar, nested rules, imports, additional color spaces and at-rules. Complete inline formatting, bidi, vertical writing, floats, tables, multicolumn layout, fragmentation, subgrid and nested scrollports. Run full style and layout fixture suites. |
| `lib/fonts` | [Font loading, shaping, outlines, color glyphs, caching and discovery](../fonts/), [WOFF and WOFF2](../webfonts/) | Full generated table access, hinting, remaining PostScript operators and COLR paints, Windows discovery, persistent font index, platform fallback, URL acquisition, Wasm wrapper, upstream tools and complete oracle runs. |
| `lib/graphics` | [Geometry, atlas, blending and filters](../graphics/), [PNG, JPEG, EXIF and ICC](../codec/) | GPU scene construction and submission, retained UI scene and editor, UI renderer and browser host, full vector stroking and filter pipeline. Remaining JPEG and profile limitations are in [JPEG](../codec/JPEG.md) and [color management](../codec/COLOR.md). |
| `lib/svg` | [Static paths, styling, clipping, masks, compositing and CPU rasterization](../svg/) | Text and image elements, patterns and markers, animation, lighting and turbulence, complete clip/mask/filter semantics, XML conformance, external resources, GPU and Wasm renderers. Extend exact fixture comparisons beyond the covered cases. |
| `lib/gfx` | [Math, retained scenes, sprite stage, render data and picking](../gfx/), [motion and trim paths](../motion/) | glTF and GLB loading, deformation, animation mixing, environment lighting, meshes and materials, shader graph, render graph, engine, GPU pipeline, surface and UI bridges, extrusion, browser/Wasm and npm bindings. |
| `lib/native` | [Headless window, events, menu, clipboard and shell state](../window/) | AppKit, Win32, X11, Wayland and browser hosts, accessibility publishing, canvas layers, native dialogs, device and surface lifecycle, WebGPU ABI, Dawn, Metal and platform smoke suites. |
| `loom` | [HTML, components, navigation, message loop, event routing and keyed rows](../loom/), [Markdown](../markdown/) | Live DOM mutation and hydration, asynchronous effects and nested instances, tree/window hosts, full galleries, mirror and inspector, devtools, Ghostty terminal and VT, examples, compatibility and negative suites. |
| `silk-ui` | [Tree, keyboard and pointer interaction, navigation and virtual lists](../silkui/), [sprites](../sprites/), [Tailwind](../tailwind/) | Full protocol, styling and editing, assets, text service, painting and input hosts. Browser, native, WebView and JS bridges, transport, D-Bus, screen reader and AccessKit, inspector, npm/React/Foldkit/Vite integrations, docs apps and benchmark harnesses. |
| `silkjs` | [Source indexes, PC2LINE, extended UTF-8 and directives](../silkjs/), [offline package graph](../silkjs_pm/), [complete-buffer codecs](../compression/) | Engine parser, bytecode, VM, ownership and GC, standard objects, modules, internationalization and regex. Node and web runtime, event loop, CLI, inspector, N-API, database, HTTP, TLS and Wasm integrations. Incremental compression, dictionaries and workers. Package fetching, installation, lockfiles, scripts and full peer contexts. Run test262, compatibility and performance harnesses. |
| Root, `bench` and cross-package tooling | [Tasks](../tasks.vel), [integration checks](../integration/), [benchmarks](../benchmarks/) | Workspace-wide build planning, CI, packaging and cross-platform tests, original Wasm backend study, full differential engine, UI, rendering and workload benchmarks. |

## How to verify

Compare a change with the source path and fixture definitions at the pinned revision. Exercise both Vel backends at debug and optimized settings, and use an external package consumer for facade changes. Record the input, output check, compiler, host, optimization and repetitions for a performance claim. The [runtime comparison](../benchmarks/ports.csv) covers the original seven Vel benchmark executables. [JPEG](../codec/JPEG.md) separately compares against Silk. Neither covers whole applications.

To refresh the inventory, list all tracked manifests with `git -C ../modules ls-files '*silk.toml' '*package.json'`, reconcile each path with the catalog, and review the public exports and upstream test targets before changing coverage. The `vel_directories` field uses space-separated paths from the Vel checkout. Examples, tests and tool manifests are retained to make missed fixtures visible.

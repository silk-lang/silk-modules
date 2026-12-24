# Modules to Silk migration: what remains

Mapped on 2026-12-16 from the four repositories. Nothing was built or run for this map, because the Silk compiler could not be downloaded in the cloud container (see item 0).

## Where things stand

| Thing | State |
|---|---|
| Source being ported | `silk-lang/modules` main at `f87d615`. This is still the tip of main, so the port's pin is current. |
| The port | `silk-lang/silk-modules` branch `port-module-parity` at `c215f7c`. 786 commits ahead of main, 2,423 Silk files. No pull request is open for it. |
| silk-modules main | `fa18025`. It only has the 20 or so original modules, already converted to the modern Silk syntax (PR 6, merged Dec 15). |
| Compiler the port was verified with | `silk-lang/silk` branch `local-package-resolution` at `671aa3c`. 79 commits that are not on silk main, and it sits 238 commits behind main. |
| silk main | `67e58db`. Legacy syntax and the `silk migrate` tool were removed here (PRs 3, 4, 5 on Dec 14 and 15). |
| The previous session's own notes | `porting/README.md`, `porting/TESTS.md`, `porting/VERIFICATION.md` on `port-module-parity`. The catalog lists all 292 source manifests as "partial" and none as "open". All 4,094 named original Silk tests have a reviewed Silk counterpart. |

The main finding is that the port cannot be compiled by today's compiler. The whole branch is written in the old syntax (about 8,400 C-style casts such as `(u8)x`, and no `@cast<u8>(x)` at all), and it relies on 79 compiler and standard library commits that never reached silk main. Items 1 and 2 fix that and everything else builds on them.

## Blocking, do these first

**0. Give the cloud container a compiler.** `releases.silklang.org` is denied by the network policy, so neither `install.sh` nor `tools/build-stage0.sh` can fetch Silk. Silk is self-hosted, so there is no source-only build. Either allow that host in a cloud environment for this project, or run the build steps on a real Mac. Every other item needs this.

**1. Bring the 79 compiler commits onto silk main.** Branch `local-package-resolution` in `silk-lang/silk`. They are compiler fixes (generic layouts, partial moves and drops, cache invalidation, x86 and LLVM code generation, freestanding Wasm exports, Windows dynamic libraries) and standard library additions the port calls (cSHAKE, TurboSHAKE and KangarooTwelve in `std.crypto.sha3`, resolver hints, Base64 decoding, DEFLATE speed, TCP address reuse). The branch is in the old syntax, so each change has to be converted and replayed on main. silk main has moved 238 commits, including today's fixes SILK-8, SILK-9 and SILK-10, so some may already be fixed differently. Gate: the bootstrap fixed point plus the compiler's own suites.
Can be split in two: (a) standard library additions, (b) compiler fixes.

**2. Convert `port-module-parity` to the modern syntax and merge it into silk-modules main.** Build the compiler at silk `026be13` (the Phase 2 merge, the last one that still has `silk migrate`), run the migrator over the branch, then merge main. A trial merge shows 49 conflicting files, all in the original modules that main converted separately. Taking the branch's version and re-running the migrator should settle most of them. Gate: `silk task check all both`, `silk task optimized all both`, `silk task packages`. Depends on item 1 for the standard library calls. Then open the pull request.
The mechanical conversion can start as soon as item 0 is solved, in parallel with item 1.

**3. Add CI to silk-modules.** The repository has no workflows. The source repository has `ci.yml`, `nightly.yml`, `docs.yml` and `publish-silkui-npm.yml`. The port already has `silk task ci-plan` to choose jobs from changed directories, so the workflow is mostly wiring. Independent of everything except item 0.

## Remaining port work, one thread each

These come from the "Remaining work by subsystem" table in `porting/README.md`. They touch separate directories, so they can run side by side once item 2 has landed (or on top of the converted branch before it merges).

**4. SilkJS engine conformance.** The largest gap. `silkjs/README.md` says many advanced constructs still return `Unsupported`: asynchronous scheduling in the standalone VM, independent realms, most standard objects, property descriptor and proxy details, regex and internationalization. Full Test262 is open. Only 112 runner scenarios and 29 enabled files pass. Suggested split into three threads: parser and VM semantics, standard objects with Intl and regex, Test262 expansion with agents and realms.

**5. SilkJS Node and web APIs.** Inspector (remote worker events and trace collection are unsupported), N-API, HTTP sockets, TLS, crypto, WASI, streaming Wasm, compression callbacks in the background, stream backpressure, full WHATWG URL behaviour and Windows file URLs. The TypeScript loader lacks source-map stack translation, JSX and the full Node flag surface.

**6. SilkJS package manager.** Parallel acquisition, incremental install, lifecycle scripts, nested peer contexts.

**7. SilkJS performance.** The verification notes name React mount and streaming as the biggest known gap against the original Silk. The port has no JIT. The source repository has an open pull request (modules PR 2) that brings a JIT into SilkJS, which is not part of the pinned revision. The owner confirmed the JIT is in scope, so this item includes porting it.

**8. CSS and layout.** Extend CSSOM and Typed OM, selector and property grammar, nested rules, imports and at-rules. Layout still lacks complete inline formatting, bidi, mixed writing modes, floats, tables, multicolumn, fragmentation and some grid, subgrid and scrollport cases. 303 of 317 browser cases match with default fonts.

**9. Fonts.** Hinting is disabled. Remaining PostScript operators and COLR paints, platform fallback, native HTTP adapter for web fonts, full Wasm bindings, variation models above 64 axes.

**10. Graphics and codecs.** GPU scene coverage, full UI renderer and browser host, the rest of vector rasterization, stroking and the filter pipeline. JPEG and colour profile limits are listed in `codec/JPEG.md` and `codec/COLOR.md`.

**11. SVG.** Text layout edge cases, external images and resources, patterns, markers, more animation semantics, clip, mask and filter completeness, less CPU fallback in the GPU renderer. Six of 17 rasterization tests have no direct mapping.

**12. GFX (3D).** Sparse and compressed glTF, indexed renderer, animation mixing, lighting and materials, shader and render graph execution, SVG extrusion, browser, Wasm and npm bindings.

**13. Silk UI.** Full protocol, styling, text service, compositor and input hosts, the browser, native, WebView and JS bridges, lock-free transport (the Silk queue uses a mutex), assistive text ranges, inspector host commands, legacy SILKCSS compatibility, Vite dev server, docs apps.

**14. Loom.** Remaining view conversions, terminal platform coverage, negative compilation fixtures. Native DevTools behaviour is already with another thread.

**15. macOS and Windows verification.** Everything so far ran on Linux x86-64 with software Vulkan. Unverified on real machines: Win32 and AppKit window adapters, accessibility, GPU surface sharing, SQLite on Windows x64 and macOS, physical GPUs. The macOS half can run on a real Mac.

**16. Root tooling and benchmarks.** Packaging, cross-platform test plans, WASI comparisons, and the full differential engine, UI, rendering and workload benchmarks against the original Silk.

## Already handled elsewhere, not repeated here

Cluster strict round-robin ordering, the EventSource 12 second limit under load with the combined optimized build check, and Loom DevTools end-of-field editing.

## Decisions from the owner (2026-12-16)

- The SilkJS JIT (modules PR 2) is in scope. Item 7 therefore includes porting the JIT, not only tuning the interpreter.
- "Done" means full feature parity and similar performance to the original Silk. Items 4 to 16 are all required, and each subsystem thread should finish with a measured comparison against the original Silk, recorded the way `porting/VERIFICATION.md` does.

## Status update (2026-12-16, evening)

Other threads have since closed part of this list, according to project memory:

- Item 0: `releases.silklang.org` turned out to be reachable from thread containers, so the compiler can be installed with `silk/install.sh --release ID`.
- Item 1: done. vel PR 10 put the 79 commits on silk main in the new syntax (release 685-2fec19dc79f3).
- Item 3: done. silk-modules PR 8 added CI, green on main.
- The old session's unpushed work was rescued into `port-module-parity` by silk-modules PR 11 (tip `fe95af7`).
- Item 2 (convert `port-module-parity` and merge it) is the remaining gate before the subsystem threads start.

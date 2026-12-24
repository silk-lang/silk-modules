# Original Silk to Silk modules migration: handoff

Status as of 2026-12-18. This folder is self-contained: everything the earlier work kept in private notes is copied here. Start with this file, then read the note for the area you work on in `notes/`.

## Goal

Port every module in `silk-lang/modules` (pinned at `f87d615`) to Silk in this repository (`silk-lang/silk-modules`) with **full feature parity with the original Silk and similar performance**. "Similar" is measured by the differential benchmarks in `benchmarks/differential/`: the better Silk backend must be at or below **1.10x** the original Silk time on every workload (at or below 0.95x counts as faster).

## Names

This repository was called `vel-modules`, after Vel, the codename of the compiler that is now Silk. "vel PR N" in these notes means a pull request in the archived `silk-lang/vel` repository. "The original Silk" is the compiler that the new one replaced; `sh tools/install-original-silk.sh` installs it to `~/.silk-original` for comparisons.

## Standing rules

- Work from the latest `main` of this repository and the latest Silk release (`https://releases.silklang.org/releases.json`, key `latest`). The CI and benchmark workflows pin Silk `11707-89fe9cefcced`, the first with operators on structs. Update their archive checksums together with the release ID.
- Merge PRs once **every** CI check run is green (not only the Linux ones; an early merge with red Loom jobs broke main for everyone).
- Pick technical approaches yourself. The owner wants results (parity plus speed), not approach questions.
- Faithful ports beat redesigns where the gap is large: `css_layout/`, `silkjs_pm/` and the embedded Node library were all fixed by translating the original file by file and treating it as the spec.
- Compare against the original Silk implementation (oracles), not only the port's own tests. The port's own reftests were produced by the port itself and do not prove parity.

## Status by subsystem

| Area | Status | Notes |
|---|---|---|
| SVG | At parity (pixel identical on resvg/W3C except 1px rounding; 9 of 11 CPU workloads within 1.1x) | `notes/svg-parity.md` |
| Fonts, including shaping speed | At parity on LLVM (all rows <=1.08x); direct backend still 1.15-1.33x on code/cjk/emoji/arabic rows | `notes/fonts-parity.md`, `notes/fonts-shaping-speed.md` |
| Graphics and codecs | At parity (byte exact; codecs faster than the original Silk) | `notes/graphics-parity.md` |
| GFX 3D | At parity (32 of 33 gate rows; darwin row needs a real Mac) | `notes/gfx3d.md` |
| CSS and layout | At parity: `css_layout/` byte identical on 1,027 fixtures, 1.04x the original Silk at -O3 (PR 300) | `notes/css-layout-parity.md` |
| Silk UI inspector and accessibility | At parity (macOS/Windows native a11y unverified) | `notes/accessibility-inspector-parity.md` |
| Silk UI text service and docs | At parity, Silk 3-4x faster | `notes/silkui-text-docs-parity.md` |
| Silk UI tree styling | At parity except ui-bench `append_row` (layout bound) | `notes/silkui-tree-styling.md`, `notes/silkui-uibench-styled.md` |
| Silk UI protocol and hosts | Mostly done; tree paint to Scene + compositor, mask-border, border-image, multiple backgrounds open | `notes/silkui-protocol-hosts.md` |
| Silk UI benchmarks | Churn first frame 17 vs 13 ms and churn memory still behind | `notes/silkui-benchmarks.md` |
| Silk UI JS bridges | Done; WebView macOS run pending | `notes/ui-js-bridges.md` |
| Loom | Core parity, benchmarks, guide apps (16 of 17 shots), navigation/Notes/Mirror, DevTools scenes. Open: last guide shot (inbox-tailwind strict), DevTools end-of-field editing, frames scene engine counters | `notes/loom-parity.md`, `notes/loom-view-conversions.md`, `notes/loom-guide-shots.md`, `notes/loom-devtools-ui.md`, `notes/loom-navigation-notes-mirror.md` |
| SilkJS Intl | 1 Test262 failure left (per-realm intrinsics) | `notes/silkjs-intl.md` |
| SilkJS Temporal | All 6,619 Test262 tests pass; native port near the original Silk speed | `notes/silkjs-temporal.md` |
| SilkJS package manager | At parity (26/26 harness, identical real install) | `notes/silkjs-pm-parity.md` |
| SilkJS Node and web APIs | Original Node library embedded; compat harness 70-75 of 93 | `notes/silkjs-node-api-parity.md`, `notes/silkjs-node-compat-progress.md`, `notes/silkjs-nodelib-host.md` |
| SilkJS standard objects | Typed arrays and Array generic paths remain (~1,676 built-ins failures at last full sweep) | `notes/silkjs-standard-objects.md`, `migration/test262-failures-by-owner.md` |
| SilkJS parser and VM | ~210 language failures, ~94 of them `import defer` (not in the original either) | `notes/silkjs-parser-vm.md` |
| SilkJS RegExp | 24 failures left, all VM-wide; speed PR open | `notes/silkjs-regexp-parity.md` |
| SilkJS speed | About 2x slower than the original Silk on React; JIT compiles functions but gives no speedup yet | `notes/silkjs-performance.md`, `notes/silkjs-interpreter-speed.md`, `notes/silkjs-runtime-perf.md`, `migration/silkjs-jit-plan.md` |
| silk compiler | Direct backend and LLVM speedups and bug fixes released (up to 730) | `notes/silk-compiler-notes.md`, `notes/silk-direct-*.md`, `notes/silk-llvm-perf.md`, `notes/silk-windows.md` |
| macOS and Windows real-machine verification | Not started; needs real hardware | see "Remaining gaps" |

## Open PRs

- [PR 299](https://github.com/silk-lang/silk-modules/pull/299) (SilkJS faster object/array literals) was merged on Dec 18 (7207275).
- [PR 129](https://github.com/silk-lang/silk-modules/pull/129): SilkJS spec Array paths for exotic arrays, Array.from/of with custom constructors. Merge latest main, re-measure Test262 built-ins, merge when green.
- [PR 117](https://github.com/silk-lang/silk-modules/pull/117): SilkJS RegExp regex-side costs on the V8 regexp bench. Same: merge main, re-measure, merge when green.

## Remaining gaps, in priority order

1. **SilkJS speed** (about 2x the original Silk on React). Next steps: a shared per-site property read cache usable by both the `tier` loop and the JIT, a cheaper `jitCall`/`CallFast` path, `invokeAs` prologue spills, native Promise (promise chains are 40-70x slower than Node). Measure with callgrind instruction totals on the React driver (`stream BUNDLE 100 60`).
2. **SilkJS standard objects and parser/VM leftovers** (typed arrays, Array generic receivers, Function caller/arguments; `super()` in eval, with/compound assignment reference timing, module namespace internals, per-realm JS prelude built-ins).
3. **Silk UI**: churn first frame (17 vs 13 ms) and churn memory; protocol/hosts tree paint to Scene + compositor; ui-bench `append_row` (css_layout flex-column relayout carries nothing between frames).
4. **Loom**: make native-inbox-tailwind shot strict, DevTools end-of-field editing, switch the real DevTools window to `loom/devtools_ui`.
5. **Direct backend speed** where only LLVM is at parity (fonts code/cjk/emoji rows, graphics fills/polygon, Loom wall update/pan): needs larger cross-module inlining and better register allocation in silk.
6. **macOS and Windows verification on real machines**: Win32 and AppKit window adapters, accessibility, GPU surface sharing (Metal), SQLite on Windows x64 and macOS, physical GPUs, WebView (`python3 ui_webview/native_test/check.py --hardware`), gfx darwin gate. Nothing here has run on real hardware.
7. Bump CI `SILK_RELEASE` to the latest release (730) and remove compiler workarounds noted in the area notes (fonts `spill.silk`, `css_layout` commented workarounds, `silkui/live_svg_tests.silk` tables).

## How to build and test

Container prerequisites: network access to `releases.silklang.org`, `github.com` (git and release downloads), `nodejs.org`, `ziglang.org`. Silk is self-hosted; there is no source-only build.

```sh
# Silk compiler (from a silk-lang/silk checkout next to this repo)
sh ../silk/install.sh --latest      # or --release <id>
export PATH=$HOME/.silk/bin:$PATH

# Whole repo checks, both backends (what CI runs)
silk task check all both
silk task optimized all direct    # and llvm
silk task packages                # covers accesskit, screen_reader, silkjs_jit_front, etc.

# Loom groups (CI runs these too)
sh loom/check unit-tests ; xvfb-run -a sh loom/check native direct ; sh loom/check goldens
```

GPU checks in a container: `sh gpu/prepare.sh` (or `silk task graphics prepare`), `apt-get install -y mesa-vulkan-drivers libvulkan1`, then `VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json` (lavapipe) or SwiftShader from the Playwright Chromium. Browser suites: `CHROMIUM=/opt/pw-browsers/chromium`.

Original Silk toolchain (the oracle for every comparison): pinned `0.1.0-dev.119+69cd26ea5991`, install per `notes/silk-toolchain.md`. Keep a `silk-lang/modules` checkout at `f87d615` in `../modules`.

Differential benchmarks: `python3 benchmarks/differential/run.py <subsystem> --cpu 2` (see `notes/differential-benchmarks.md`). Each area should end its work with its suite refreshed.

SilkJS native runtime build and Node compat harness: `notes/silk-modules-build-setup.md`, `notes/silkjs-node-api-parity.md`. Test262: `notes/silkjs-test262.md`.

## Pitfalls that cost the most time

- **Stale caches.** Delete `~/.silk/cache` and every `.silk-cache` after switching compilers or when generic code looks stale (a generic struct gaining a field could reuse old code before vel PR 24). `benchmarks/differential` reuses `build/differential/<suite>/<backend>/` binaries if present: delete them before rerunning. `silk task check` can report success from a stale build.
- `silk build --target` ignores `-o`; output is in `.silk-cache/out/<name>`.
- Private Silk functions have no symbols: for profiling, build a scratch copy with `fn` replaced by `pub fn`, or relink LLVM objects with clang. Under valgrind PIE binaries load at 0x108000.
- Compare Test262 runs by the set of failing paths, against a runner built from current main, not by totals. Cap memory (`ulimit -v`) and use `-j 3` at most on 16 GB.
- SilkJS has two dispatch loops (`instructions` and `tier` in `silkjs/runtime.silk`) plus JIT helpers; opcode semantic changes must go into all of them.
- The original Silk's own downloader (`$ORIGINAL_SILK use`) fails TLS behind HTTPS proxies: download toolchain and Dawn archives with curl.
- Silk language gotchas collected across areas: declare functions and types before use (fields and params may now name later types), `inline`/`double`/`run`/`memo`/`switch`/`auto`/`owned`/`default` are keywords, Option has no `==`, append new fields at the END of hot generic structs (older direct releases disagreed on offsets), f32 through fn pointers was broken before release 698.
- Wasm32 guests: no std.io/fs/env/thread; gate host code with `static if (Target.os != TargetOs.Freestanding)`; the Loom canvas guest has no libm fmin/fmax.

## Map of this folder

- `notes/`: one file per area with setup, test loops, PR history and pitfalls (verbatim copies of the working notes, lightly edited to remove references to private tools). Snapshot notes (`migration-state.md`, `port-conversion.md`, `build-environment.md`, `silk-modules-build.md`) describe how the port reached `main` and are historical.
- `migration/`: backlog, plans, reference images, compiler repros and the translator. See `migration/README.md`.

Other docs already in the repo: `porting/README.md`, `porting/TESTS.md`, `porting/VERIFICATION.md`, `porting/GFX_PARITY.md`, `benchmarks/differential/README.md` and `RESULTS.md`, per-package `PORTING.md`/`PARITY.md` files.

# Verification of the Silk migration

The [source inventory](README.md) and [checked test mappings](TESTS.md) use
the original Silk modules `f87d615`. The reference Silk modules checkout is `87ca37a`.
The reference compiler build used Silk `e3eb987` with entry-only freestanding exports, generic layout cache dependencies, temporary guard cleanup and optimized Base64 decoding. The compiler reproduced its binary and passed 38 module, 399 language, 278 C, 182 backend and 330 standard library tests. Older verification results below identify their original compiler. The checks measure specific inputs and leave the remaining subsystem work in the inventory open.

## Builds and tests

Linux x86-64 checks using Silk `a7db2ce` cover these revisions.

* Core checks passed for 56 suites in each of the standard and optimized builds at
  `f9fab3e` with the scene gradients source from `2792a3e`.
* The 29 extended suites passed all 116 combinations of Direct and LLVM,
  `-O0` and `-O3`, with `--cfg allocChecks`. Testing started at `c04e356`.
  After an interrupted run the LLVM UI checks were repeated. The Direct
  `-O0` window check caught a failed image decode in drawRange. Window and
  GPU checks were rerun with the UI at `f402f4a`, including the `currentSrc`
  fix from `ef7ca92`. GPU checks used SwiftShader.
* At `f6f6fc5`, both optimized backends passed the integrated storage, worker,
  startup, networking, HTTP/2 and inspector checks with allocation checks
  enabled. The inspector CPU profile test had one sample attribution failure
  at `9d14dcd` and passed an unchanged rerun. Sampling is timing sensitive.

| Area | Checks | Result |
|---|---|---|
| Combined runtime at `c215f7c` with Silk `671aa3c` | `silkjs-native` on Direct and LLVM at `-O3`, nine CLI scripts covering web, module, HTTP/2, network, process, startup, test runner, worker and TypeScript checks with Node 24.24.0 as the peer. The unchanged EventSource test was repeated about 400 times on four cores | Passed on both backends. The EventSource client used 0.2 s of CPU optimized and 0.5 s at `-O0` and finished in 0.7 s and 0.9 s on an idle host. Elapsed time grew in proportion to CPU contention, reaching 4.5 s optimized and 7.6 s at `-O0` with allocation checks under 48 busy processes and four concurrent copies. No run reached the 12 second limit, so the earlier debug timeout is attributed to host load |
| Target OS import resolution at `9240d01` | The same cache was used for Windows, Linux, Darwin, WASI, freestanding Wasm and Windows again | Correct imports selected. Native execution passed on Direct and LLVM |
| Modules at `0598f7f` with Silk `e3f4f33` | 56 standard and 56 optimized core runs | Passed on Linux x86-64 |
| Embedded JS UI at `4c24117` | React, Foldkit, browser globals, ProseMirror, Effect | Passed Direct and LLVM optimized allocation checks |
| JS differential at `7665565` | 133 hosted and 109 standalone scripts against Node | Both optimized backends matched |
| Shared editing at `3aaa2a2` | 2,048 edits on one document, median of nine rotated runs | CPU µs per edit were 93.06 on Direct, 90.16 on LLVM and 120.65 on the original Silk. Shorter runs varied with contention |
| GPU clustering at `6fa7298` | 24 frames at 257 × 257, 24 short-range lights, six pairs on Lavapipe | Identical checksums. Median milliseconds fell from 1,889 to 1,097 on Direct and 1,871 to 1,049 on LLVM |
| Compiler at `e3f4f33` | Two byte-identical self-hosted builds, 34 runtime module, 399 language, 278 C, 182 backend and 326 standard library checks | Passed. Both backends release initialized members after a later initializer propagates an error. Repeated cached Direct builds of the embedded UI passed. |
| Modules at `3412506` and `37cd7ce` with Silk `bd71b14` | 56 standard and 56 optimized core suites at the first revision, 116 optional runs at the second | Passed including the GPU-required window checks on Vulkan SwiftShader. These results predate subsequent engine and UI changes. |
| JavaScript registry at `01e4998` | 661 core descriptors on 93 tables extracted by running the upstream engine, independently matched against predefined atom names | Both optimized backends passed and a fresh upstream build reproduced the generated data. |
| JavaScript segmentation at `37daa80` | Unicode grapheme, word and sentence boundaries with UTF-16 indices | Direct and LLVM allocation checks passed. Sentence boundaries follow UAX 29 and segment iterators are iterable. The original Silk revision treated the entire string as one sentence and returned non-iterable iterators. |
| CRDT at `8317240` | Live interoperation with the original Silk and SQLite restarts, 260 changes, identical snapshot at 256, 7 rounds of 512 edits from four writers | Server CPU medians were 97.25 µs per edit on Direct, 109.49 on LLVM and 116.92 on the original Silk with pinned SQLite. |
| Compiler at `bd71b14` | Two identical self-hosted builds, 33 runtime module, 399 language, 278 C, 182 backend and 326 standard library checks | Passed. Replacing nested owned fields before moving the parent left zero live bytes on Direct and LLVM at both optimization levels. |
| Compiler at `fb0fa92` | Two identical bootstrap builds, 33 runtime module, 399 language, 278 C, 182 backend and 326 standard library checks | Passed. Editing an indirectly imported field also passed the allocator reproducer on both backends with a populated cache. |
| Compiler at `4d6af40` | Two identical bootstrap builds, 32 runtime module, 399 language, 278 C, 182 backend and 326 standard library checks | Passed |
| Compiler at `ec6a6f4` | Two identical bootstrap builds, 31 runtime module, 399 language and 326 standard library checks, package integrations | Passed |
| Compiler at `a14aa02` | Two successive self-hosted binaries, 399 Silk frontend, 278 C frontend, 182 backend, 326 standard library and 30 runtime module tests | Binaries byte-identical and tests passed |
| CSS at `6a21c60` with 091d89d | Geometry, documents, scrolling, cross-document boxes, and the existing CSS tests | Both backends passed at `-O0` and `-O3` with allocation checks |
| Binary64 | 6,496 finite values including every normal power of two | Both backends matched Node decimal formatting |
| Modules at `4f7f52f` with fb0fa92 | 28 suites on Direct and LLVM at both `-O0` and `-O3` | 112 runs passed |
| Optional integrations at `4f7f52f` with fb0fa92 | Ten root targets and 19 package applications, same four configurations with allocation checks | 116 runs passed |
| Package manager at `3c47d59` | Direct and LLVM offline tests at O0/O3 plus package CLI fixtures at O3 | Passed, including link repair, directory digests, build rules and lifecycle ordering |
| Package boundaries | External consumer, package aliases, shared types, compile from plan, rejection of cycles and conflicting roots | Passed |
| React | 1,000-row mount, 200 rows with 200 updates, 50 rows with 500 updates | Both backends matched Node tree counts and passed collection checks. [Timing results](../benchmarks/README.md#react-mount-and-streaming) |
| Layout | Both backends, unchanged 0.02 px comparison tolerance | 710/710 spec fixtures, 1,027/1,027 restore checks, 240/240 generated updates, 98/98 UI workloads |
| Browser layout | All 317 Chromium references retained | 303 matches with browser defaults, 316 with the upstream font, 317 with the upstream font and `--chromium-grid` |
| Loom | Real Chromium DOM, hydration, 87 template comparisons, virtual lists, focus, Canvas, keyboard and pointer | Both WebAssembly backends passed |
| Graphics | 177 named upstream vector tests mapped to Silk checks | Both backends passed, including allocation checks |
| CSS compiler | Seven stylesheets compared with the upstream JavaScript package | Diagnostics matched. Direct and LLVM produced identical VCS bytes |
| CSS colors and feature queries | 16 color groups and 16 supports groups, including deferred programs, gamut mapping and caller budgets | Both backends passed |
| Retained scenes | All 32 upstream cases, including CPU drawing and cached path coverage | Both backends passed. Software Vulkan passed 32 readbacks per backend |
| Navigation | 11 Loom scenarios covering scoped loads, clock events, hydration and retained handles | Both backends passed. Native hit testing and exit animation drawing remain separate |
| Web fonts | Nine tests with local font and HTTP fixtures, and the native HTTPS client over loopback TLS with a test CA | Both backends passed. No live-service verification |
| Font shaping | 111 shape tool cases and 41 shape harness cases, including 20,000 lookups, 65,536 steps, 70 features and long or private-use language tags | Output matched the original Silk on both backends |
| CSS properties | All 19 source tests, including 75 shorthand assertions, round trips for 337 keywords, 720 deferred size comparisons and 20,000 formatted numbers | Both backends passed |
| SVG | All 23 XML compatibility and six conditional-processing groups, plus 1,899 selected W3C reference files | Both backends passed |
| Texture atlas | Nine atlas and seven shelf tests | Both backends passed |
| Font character maps | All 37 source cases, including 32 byte-identical test inputs | Both backends passed |
| Font VARC | 45 parser cases, two glyph extent checks and four fonts | Both backends passed. Eight pinned rendering hashes matched on Direct |

The only remaining browser difference with the upstream font is a grid
item whose identical input requires x = 120 in the original Silk and x = 100 in Chromium.
The default layout follows the original Silk. The harness offers the Chromium placement rule through `--chromium-grid`. All three fixture fonts generated by Silk match the
the original Silk bytes on both backends. See the
[layout harness](../layout/harness/README.md) for the precise cases.
The Silk VCS1 stylesheet and VCP1 color formats are specific to Silk. Matching
Direct and LLVM results do not imply compatibility with the original Silk binary files.
Hardware-specific behavior outside this host remains unverified. WebGPU
checks on this machine used software Vulkan. Windows, macOS and physical
GPU paths need separate runs.

## Font shaping speed

`fonts/tools/compare.py --build-reference DIR --corpora DIR --rounds 7 --iterations 20` produced these times on one x86-64 host with Silk release 690. The script builds the LLVM programs with `-O3 -flto=thin`, as the original Silk's `--release` also uses ThinLTO. Each row is the median of three runs of the script, and each run reports the median of seven samples for one pass over the corpus, with plans reused. Runs on this host vary by up to 30%, so compare ratios, not absolute times. The checksums matched the original Silk in every row.

| Workload | Original Silk µs | Direct µs | LLVM µs | Direct / the original Silk | LLVM / the original Silk |
| --- | ---: | ---: | ---: | ---: | ---: |
| latin-prose lines | 263 | 312 | 205 | 1.19 | 0.78 |
| latin-prose words | 435 | 195 | 168 | 0.45 | 0.39 |
| ui-labels lines | 133 | 126 | 92 | 0.95 | 0.69 |
| ui-labels words | 255 | 144 | 92 | 0.56 | 0.36 |
| arabic lines | 884 | 936 | 629 | 1.06 | 0.71 |
| arabic words | 881 | 1179 | 683 | 1.34 | 0.78 |
| cjk lines | 177 | 161 | 96 | 0.91 | 0.54 |
| cjk words | 167 | 192 | 115 | 1.15 | 0.69 |
| mixed lines | 325 | 164 | 108 | 0.50 | 0.33 |
| mixed words | 307 | 139 | 95 | 0.45 | 0.31 |
| aat-latin lines | 71 | 57 | 38 | 0.80 | 0.54 |
| aat-latin words | 116 | 72 | 45 | 0.62 | 0.39 |
| code lines | 154 | 57 | 45 | 0.37 | 0.29 |
| code words | 190 | 86 | 57 | 0.45 | 0.30 |
| devanagari lines | 160 | 179 | 115 | 1.12 | 0.72 |
| devanagari words | 220 | 227 | 126 | 1.03 | 0.57 |
| emoji lines | 68 | 75 | 45 | 1.10 | 0.66 |
| emoji words | 93 | 134 | 70 | 1.44 | 0.75 |
| scripts lines | 235 | 295 | 215 | 1.26 | 0.91 |
| scripts words | 322 | 370 | 249 | 1.15 | 0.77 |

LLVM is faster than the original Silk on all workloads. The slowest ratio, 0.91 on scripts lines, was 0.88 to 0.93 across the three runs. Three changes closed the remaining gaps. First, ThinLTO lets LLVM inline calls between modules, such as the Unicode property lookups behind each mark test. Without it, scripts lines takes about 8% longer than the original Silk. Second, the normalizer builds each glyph in place in the output buffer. Before, it built the 80-byte glyph on the stack one field at a time and then copied it, and the copy read bytes that were still in the store buffer. Perf attributed about 30% of the normalizer's samples to those failed store forwards. Third, the accelerator that selects the lookups for a run also keeps its bit sets in registers instead of updating memory for every glyph. On scripts lines with ThinLTO, callgrind counts 53.5 million instructions and 4.5 million data writes for 20 passes, against 66.8 and 5.4 million for the original Silk.

Direct is within 15% of the original Silk on 16 of 20 workloads. On scripts lines it runs 1.5 times as many instructions as LLVM with ThinLTO. Calls across modules are not inlined, and a function that returns a struct by value builds it in a zeroed stack temporary and then copies it to the caller. A two-module program that returns a 224-byte struct 50 million times takes 109 instructions and 9.6 ns per call on Direct, against 34 instructions and 2.8 ns on LLVM. `fonts.gsub_core.begin` shows the same pattern with its 256-byte state.

## Reproduction

Put the matching Silk compiler on the path, with this checkout adjacent to
the pinned original Silk modules checkout. Run from the Silk modules root.

```sh
silk task check all both
silk task optimized all both
silk task packages
python3 porting/check_workspace.py
sh tools/check-integrations --list
```

For the optional matrix install the [native dependencies](../silkjs_native/),
[compression libraries](../native_compression/), [SQLite](../silkjs_sqlite/)
and [nghttp2](../silkjs_http2/) first. The browser checks require Chromium,
Playwright, Node and a WebAssembly linker. Use `CHROMIUM` or `WASM_LD` for
non-default executable locations.

```sh
sh tools/check-integrations both
for backend in direct llvm; do
  sh loom/check browser "$backend"
  sh ui_js/packages/compiler/check.sh "$backend"
done
node ui_js/packages/compiler/compare.mjs ../modules
python3 fonts/parse_harness/suite_tests.py ../modules/lib/fonts
```

## Performance limits

The [paired runtime results](../benchmarks/README.md) use the same compiler
for the starting and expanded Silk modules. The 26 measured medians are
lower. No global performance guarantee follows from this set. Several
focused measurements have small positive deltas. The most significant
known gap against the original Silk is React mount and streaming in the JavaScript VM.
In the [compiler comparison](../benchmarks/README.md#compiler-costs-at-41fea53)
the 20-module Direct workload took 2.1% more cold CPU time and 0.13 ms
more warm CPU time than at Silk 45dbae8.

For SVG rasterization, all 17 source tests have reviewed mappings: five
through the whole-file rows for the clip and image sampling suites and
twelve through individual rows. The six that use nested pictures, pattern
commands or filter validation are checked against the Silk representation
in [the executor checks](../svg/executor_tests.silk), [the pattern scene
checks](../svg/pattern_scene_tests.silk) and [the raster checks](../svg/raster_tests.silk).
Filter and layer command validation runs on the executor preflight plan,
because Silk lowers filters to device images while recording. Rejections
carry the same error kind as the original through `DisplayList.status`
and `DisplayList.embedStatus`. The retained path cache uses dense alpha masks.
Its memory cost relative to the original Silk’s sparse strips is unmeasured.

The proposed change to link identifier sites during scope discovery was
left out of the implementation. Although it reduced isolated resolver CPU
by about 13%, two same-core trials showed small increases in LLVM whole-job
medians. The added binding and allocation-failure checks run against the
unchanged resolver.

## Native CLI process CPU time

The earlier inspector build (`00dc528`, Silk `48a1fd7`) and the Fetch server
build (`f9fab3e`, Silk `a7db2ce`) used `-O3 --cfg allocChecks`. Each cell
is the median child user plus system CPU time in milliseconds over 31
paired rounds on Linux x86-64. Rounds alternated execution order and used
the median of three fresh processes per build with the same CPU affinity.

| Expression or workload | Direct earlier | Direct later | LLVM earlier | LLVM later |
| --- | ---: | ---: | ---: | ---: |
| `1+1` | 12.540 | 7.690 | 11.099 | 7.275 |
| `Buffer.from('hello')` | 13.128 | 7.997 | 10.880 | 6.620 |
| 20,000 additions of a numeric object field | 16.061 | 11.176 | 13.636 | 9.368 |

All measurements include startup, image decoding and shutdown. The
compiler and runtime both changed. These comparisons cannot isolate the
effect of a single patch or predict performance for a long-lived server.

## GFX

The [CPU benchmarks](../gfx/bench/README.md) compare tracks, springs,
matrices, scene updates and view extraction, BVH builds and ray casts,
WGSL emission and text extrusion with the original Silk gfx modules at f87d615.
Each cell is the median CPU time in milliseconds over eight interleaved
runs at Silk LLVM `-O3 -flto` and the original Silk `--release`, on a shared Linux x86-64
machine.

| Workload | Original Silk | Silk |
| --- | ---: | ---: |
| tracks | 69.74 | 15.48 |
| spring | 84.19 | 45.25 |
| matrices | 145.65 | 100.62 |
| scene-update | 48.03 | 51.82 |
| scene-extract | 68.98 | 74.54 |
| bvh-build | 249.61 | 19.23 |
| bvh-cast | 9.39 | 9.57 |
| shader-wgsl | 41.77 | 13.35 |
| extrude-text | 16.96 | 20.44 |

Text extrusion makes 2,900 triangles per mesh in Silk and 1,732 in the original Silk,
so its time per triangle is lower in Silk. glTF loading and animation are
not compared, because the original Silk's loader and seek upload to a GPU device.
`silk task check gfx both`, `silk task optimized gfx both`, `silk run` in
`gfx/example` and the SVG host suite in `gfx/svg/tests` passed on Direct
and LLVM.

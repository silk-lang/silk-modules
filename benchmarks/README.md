# Silk module benchmarks

For the current Silk against the original Silk comparison of every subsystem, see the
[differential suite](differential/) and its [results](differential/RESULTS.md).
The sections below are earlier one-off measurements, mostly between Silk revisions.

## CPU time at Silk modules 13ac8dd

The [latest comparison](cpu-13ac8dd.csv) ran the same seven programs
against starting revision 87ca37a. Both used Silk 41fea53 at `-O3` on
Linux x86-64. Each program ran one warmup, then 21 alternating process
CPU pairs on logical CPU 2. All checked non-timing outputs matched.
All 26 paired medians and interquartile ranges were below zero.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −28.2% | −31.6% |
| Mark shaping | −15.8% | −13.9% |
| SVG icon | −31.1% | −44.4% |
| Reversed children | −65.5% | −54.1% |
| Blur and dilation | −52.1% | −51.9% |
| Atlas packing | −87.5% | −90.3% |
| CSS cascade | −29.9% | −20.7% |
| WOFF1 | −42.4% | −33.4% |

An [earlier run](cpu-18977cc.csv) at 18977cc with Silk ef866bb overlapped
large builds. LLVM mark shaping was 8.0% slower, with the middle half
of changes spread from −17.0% to +36.5%. The latest run kept the large
builds separate. Both revisions and the load changed between runs.

The [React driver](#react-mount-and-streaming) still has a substantial
performance gap against the original Silk. The seven-program comparison omits the VM,
browser rendering, startup, GPU memory and new APIs without prior versions.
A separate long-gradient check used 11 alternating CPU pairs, three fills
at 320 × 120 with 511 stops and identical pixel checksums. Binary search
reduced median CPU from 32.95 to 14.47 ms on Direct and from 24.72 to
8.58 ms on LLVM compared with the previous linear scan.

### Compiler costs at 41fea53

The 20-module workload described [below](#compiler-costs-at-ef866bb)
ran 31 times in rotating order on logical CPU 3. Each build produced
and ran an executable. Median process times include system CPU.

| Compiler | Cold CPU | Warm CPU | Cold peak RSS |
|---|---:|---:|---:|
| Silk 45dbae8 | 140.26 ms | 1.98 ms | 27.71 MiB |
| Silk ef866bb | 144.93 ms | 2.17 ms | 28.02 MiB |
| Silk 41fea53 | 143.23 ms | 2.11 ms | 28.66 MiB |
| C frontend | 244.87 ms | 1.90 ms | 46.33 MiB |

Compared with the starting compiler, cold CPU increased by 2.1%, warm CPU
by 0.13 ms and cold peak memory by 0.95 MiB in this run. Timing varied
between runs. The latest enum parsing change lowered both CPU medians
relative to ef866bb in this comparison.

## CPU time at Silk modules 892fdbf

The [21-pair comparison](cpu-892fdbf.csv) includes the new CSS packages, vector filters, ARIA and DOM template support. Both revisions used Silk ef866bb and the same standard library on Linux x86-64 with `-O3` on logical CPU 2. Each pair alternated run order against 87ca37a. Every checked workload produced the same non-timing output. All 26 paired CPU medians were lower. The middle half of the LLVM ligature results crossed zero. All other interquartile ranges were below zero.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −32.6% | −29.0% |
| Mark shaping | −11.1% | −17.1% |
| SVG icon | −29.2% | −39.4% |
| Reversed children | −66.7% | −58.6% |
| Blur and dilation | −52.2% | −45.1% |
| Atlas packing | −73.7% | −73.1% |
| CSS cascade | −31.4% | −23.1% |
| WOFF1 | −45.6% | −32.1% |

The numbers compare Silk revisions. They predate the new CSS program index and further scope fixes. They cover seven programs and exclude the JavaScript VM. In particular, see [React](#react-mount-and-streaming) for a material gap against the original Silk.

* The [Loom template workload](../loom/dom_template_bench.silk) reduced a 350-row update from 78,192 to 18,521 bytes. Both guests passed 87 comparisons with the original browser host. On Chromium the median application time in 31 alternating pairs fell from 9.4 to 5.3 ms with the Direct fixture and 8.5 to 4.9 ms with LLVM. Encoding an update has its own cost. The template path is opt-in.
* The checked stylesheet compiler now shares its validation pass with WebAssembly. Across 31 alternating process CPU pairs relative to aa57804, Direct medians changed by +2.2% on the large Tailwind fixture, −0.1% on the small one and +1.4% on plain CSS. LLVM medians changed by −2.8%, −0.3% and −0.5%. All six interquartile ranges crossed zero. Diagnostics matched. The new compiler removes five unsupported file-selector-button rules from the large fixture. Other records were equivalent.
* Whole-image filters on 128² inputs used 26.6% less CPU for box blur on Direct and 25.3% less on LLVM. For displacement the reductions were 33.4% and 47.2%. Direct kernel blur and morphology rose 1.7% and 1.2% in these runs. The figures are medians over 112 interleaved pairs per workload. No conclusion about all image sizes or hardware follows from this set.

## CPU time at Silk modules 7985ed2

[All 26 comparisons](cpu-7985ed2.csv) used Silk ef866bb, Linux x86-64, logical CPU 2 and `-O3`. Each backend ran 21 alternating process CPU pairs against the starting Silk modules revision 87ca37a. The non-timing output matched for every workload. All paired medians were lower. Direct flex's middle half ranged from −27.3% to +9.4%. The other 25 interquartile ranges were below zero.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −32.1% | −37.6% |
| Mark shaping | −14.2% | −12.8% |
| SVG icon | −25.1% | −39.5% |
| Reversed children | −63.5% | −48.7% |
| Blur and dilation | −42.6% | −32.9% |
| CSS cascade | −23.7% | −14.1% |
| WOFF1 | −44.4% | −31.4% |

The snapshot predates shadow selectors, analytic stroke curves and DOM template discovery. A separate 23-pair CSS run after adding shadow selectors measured −24.9% Direct and −17.1% LLVM against 87ca37a. The seven programs omit JavaScript. In particular, React mount and streaming still use considerably more CPU than the original Silk.

### Focused checks

* The revised keyed diff matched the old mutation plans in 32,768 randomized cases. [31 pairs against 87ca37a](loom-primary.csv) found a 66.2% Direct and 59.5% LLVM reduction on reversal. [Additional patterns](loom-extra.csv) show the largest gains for append, prepend and update. LLVM shuffle rose 1.1% with an interquartile range from −3.6% to +7.9%.
* In nine alternating runs on logical CPU 1, 30,000 arc joins took a median 100.325 ms in the original Silk, 80.859 ms in Silk Direct and 58.249 ms in Silk LLVM. All emitted 2,205,000 vertices and matched the sampled coordinate sum within 1e-8. This measures joins alone.
* For 4 × 256² pixels, the new gradient and image spans matched the previous Silk vector paint output. Across 27 interleaved trials, linear gradients fell from 1,986 to 1,030 µs Direct and 1,210 to 748 µs LLVM. Bilinear repeat with translation fell from 9,217 to 98 µs Direct and 4,780 to 47 µs LLVM.
* The JavaScript VM now fuses discarded loads and keeps observable getters and instruction accounting. A discard-heavy loop used 7.1% less CPU Direct and 9.5% less LLVM. Together with the vector slice change, paired React mount and streaming medians fell 8.1% and 9.0% Direct (three pairs), 0.1% and 0.7% LLVM (seven pairs). Peak memory stayed similar.

### Compiler costs at ef866bb

Seven rotating runs on logical CPU 3 built and ran a 20-module integer workload with 100 functions per module using the Direct backend at `-O0`. The C frontend compiled the equivalent 20 C sources. Each cold build used an empty cache and each warm build reused its own cache. These are medians on a shared host.

| Compiler | Cold wall | Warm wall | Cold CPU | Warm CPU | Cold peak RSS |
|---|---:|---:|---:|---:|---:|
| Silk 45dbae8 | 192.34 ms | 2.79 ms | 185.11 ms | 2.51 ms | 27.62 MiB |
| Silk ef866bb | 156.25 ms | 2.80 ms | 151.81 ms | 2.57 ms | 28.56 MiB |
| C frontend | 276.83 ms | 2.81 ms | 263.04 ms | 2.49 ms | 46.36 MiB |

Cold CPU fell 18% from the starting compiler. Cold peak memory rose 0.94 MiB. Warm CPU rose by 0.06 ms in this run and fell by 0.25 ms in another seven-run trial.

## CPU time at Silk modules 3933618

[The 21-pair run](cpu-3933618.csv) compares 3933618 against 87ca37a on Linux x86-64. Both builds used Silk 37d77e0, `-O3` and logical CPU 2. All 26 paired CPU medians fell. The middle half of the LLVM reverse-order Loom samples spans zero (−5.5% to +3.2%). The other 25 interquartile ranges are below zero. Each run also checked the non-timing output. The comparison predates the latest geometry and fragmentation changes. The React workloads and other comparisons with the original Silk need independent measurements.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −36.4% | −41.0% |
| Mark shaping | −12.9% | −16.2% |
| SVG icon | −32.3% | −42.0% |
| Unchanged children | −88.2% | −82.5% |
| Atlas packing | −72.3% | −70.9% |
| CSS cascade | −16.4% | −7.0% |
| WOFF1 | −45.3% | −33.7% |

## CPU time at Silk modules e152450

[The 21-pair run](cpu-e152450.csv) compares an isolated checkout with 87ca37a. Both builds used the same Silk compiler (sources through c8e286b), `-O3`, Linux x86-64 and logical CPU 2. The runner checked the non-timing output each time. Across the 26 workload and backend combinations, 21 paired CPU medians fell. Five rose by 0.2–3.5% in mark shaping and Loom reconciliation. All five interquartile ranges included zero. This measures changes to existing Silk modules. It does not establish parity with the original Silk or cover the later subgrid and font set additions.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −35.4% | −31.9% |
| Ligatures | −26.7% | −12.4% |
| SVG icon | −32.4% | −44.2% |
| Blur and dilation | −48.1% | −38.4% |
| Atlas packing | −73.1% | −73.4% |
| CSS cascade | −16.8% | −13.4% |
| WOFF1 | −42.4% | −31.3% |

## CPU time at Silk modules e99f3f8

[Process CPU timings](cpu-e99f3f8.csv) compare the modules at 87ca37a with the port on Linux x86-64. Both builds used Silk ddfc6f5 with the same standard library and `-O3`. [The runner](cpu.py) makes two temporary copies, replaces the clock import in their seven benchmark drivers with [a Linux process clock](cpu.silk), and uses the same checks and alternating order as the wall timer. Run this from the checkout with Silk on the path, choosing an available logical CPU.

```sh
taskset -c 2 python3 benchmarks/cpu.py --baseline 87ca37a --pairs 21
```

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −35.5% | −34.1% |
| Ligatures | −25.7% | −13.6% |
| SVG icon | −28.0% | −41.0% |
| Blur and dilation | −49.1% | −36.6% |
| Atlas packing | −72.4% | −72.6% |
| CSS cascade | −17.6% | −4.7% |
| WOFF1 | −46.0% | −31.8% |

20 of 26 paired medians decreased. The other six rose by 0.4–1.6% in mark shaping and Loom reconciliation. All six interquartile ranges crossed zero. These figures compare two versions of the Silk implementations. They do not establish performance against the original Silk.

## Wall time at Silk modules 38cac1d

[Paired runtime data](latest.csv) compares 87ca37a with the expanded ports on Linux x86-64, logical CPU 2 in a shared VM. Both used Silk 13652c9 at `-O3`. The candidate graphics and webfont executables include the new DEFLATE decoder from d07c19b. The [runner](compare.py) discarded a warmup, alternated launch order, verified matching non-timing output on every run and recorded 21 pairs per workload. Negative percentages indicate shorter times.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −12.2% | −18.1% |
| SVG icon | −31.6% | −41.8% |
| CSS cascade | −13.2% | −7.0% |
| Blur and dilation | −50.9% | −42.0% |
| Atlas packing | −73.5% | −75.5% |
| WOFF1 | −45.1% | −35.2% |

Of 26 paired medians, 22 were lower. The four higher medians ranged from +0.7% to +10.2%, with interquartile ranges crossing zero. A [51-pair repeat](repeat-38cac1d.csv) found Direct ligature shaping 11.2% slower. Loom had byte-identical machine code on both builds despite timing variation. [Earlier results](selfhost-eb70b51.csv) used the same benchmark programs at Silk eb70b51.

The subsequent single-pass ASCII shaper reduced the cost of forming ligatures. In 15 alternating pairs with the same fixture, 240,000 iterations per process, the paired median CPU change against 87ca37a was −26.2% on Direct and −12.1% on LLVM. Both versions produced checksum 2070414. The general shaper remains the fallback for unhandled input.

[Geometry picking](../gfx/engine/bench/) was tested directly against the original Silk. After enabling LLVM LTO and inlining geometry queries, the Silk scalar loop used 9.03 ms of user CPU versus 21.18 ms for the original Silk. The Silk row API used 19.05 ms versus 21.62 ms for individual original Silk queries. Without LTO, the earlier Silk scalar loop was slower. [UI text](../silkui/TEXT.md) covers Latin workloads and an Arabic checksum difference. [The native UI renderer](../graphics/ui_renderer/) has software Vulkan measurements without a matching original Silk benchmark.

### Compiler costs at 4115144

The following seven rotating rounds used the same generated 20-module input, 2,000 functions in total. The two LLVM-built Silk compilers and the current C frontend targeted Direct at `-O0`. Each cold build used an empty cache and the next invocation reused it. Every executable was run and checked.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Warm CPU | Cold peak RSS |
|---|---:|---:|---:|---:|---:|
| Silk 45dbae8 | 316.16 ms | 3.16 ms | 228.17 ms | 2.63 ms | 27.57 MiB |
| Silk 4115144 | 243.23 ms | 2.69 ms | 192.84 ms | 2.43 ms | 28.86 MiB |
| C via 4115144 | 451.10 ms | 2.97 ms | 339.17 ms | 2.56 ms | 46.33 MiB |

Cold Silk CPU time fell 15.5% while peak memory rose 1.29 MiB.

### Compiler costs at 139c4d6

A separate seven-round measurement used the 20-module workload described below. Each Silk compiler used LLVM at `-O2` and compiled the workload with Direct at `-O0`. Results are medians. The same driver compiled the C translation.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Cold peak RSS |
|---|---:|---:|---:|---:|
| Silk 45dbae8 | 321.49 ms | 3.31 ms | 256.51 ms | 27.64 MiB |
| Silk 139c4d6 | 272.46 ms | 3.00 ms | 212.13 ms | 28.81 MiB |
| C via 139c4d6 | 370.66 ms | 3.01 ms | 288.12 ms | 46.44 MiB |

Peak memory for the cold Silk build rose by 1.17 MiB. This workload does not measure large package graphs or link-time optimization.

## Runtime measurements at Silk 05c6267

[These measurements](selfhost-05c6267.csv) compare Silk modules 7b7809f against 87ca37a on Linux x86-64. Both used the same compiler, standard library and optimization level (`-O3`). [The paired runner](compare.py) pinned both executables to logical CPU 2 in a shared VM. It discarded a warmup, reversed order on alternate pairs, and checked all outputs across 21 pairs. Lower is faster.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −12.8% | −22.1% |
| SVG icon | −8.5% | −17.7% |
| CSS cascade | −9.0% | −19.5% |

Of 26 paired medians, 16 fell, one rounded to zero and nine rose by 0.1–3.7%. All nine increases had interquartile ranges crossing zero. The measurements do not rule out regressions.

[CRDT timings and checksums](crdt-05c6267.csv) compare the seeded editor benchmark against the pinned original Silk source with [a clock reporting change](crdt-clock.patch) to avoid millisecond truncation. All six checksums matched. In 33 rounds both Silk backends had lower medians on all six workloads. For example, 50 checkouts took 64.056 ms in the original Silk, 37.866 ms with Silk Direct, and 33.168 ms with Silk LLVM.

[WebGPU](../gpu/bench/compare.py) compared CPU nanoseconds per frame against the original Silk release executable using Dawn, Mesa 25.0.7 Lavapipe Vulkan and two software rasterizer threads. Five pairs of five frames passed the output checks. Silk to the original Silk median ratios were 0.915 for draws, 0.963 for writes, 0.932 for binds, 1.312 for 10,000 rectangles and 0.896 for 100,000 rectangles. The 10,000-rectangle case changed direction over seven pairs of 15 frames. It measured 54,540 ns in Silk and 62,667 ns in the original Silk, ratio 0.870. The shared VM showed considerable variance. These software Vulkan numbers do not characterize discrete GPU performance.

The compiler comparison below was repeated with Silk 05c6267. Median cold elapsed time was 149.79 ms versus 150.77 ms on 45dbae8 and 226.43 ms for C. Cold CPU time increased from 146.39 ms to 147.94 ms, peak memory from 27.61 to 28.84 MiB, and warm elapsed time from 2.21 ms to 2.46 ms. C used 217.94 ms of cold CPU, 46.33 MiB peak memory and 2.40 ms warm elapsed.

## Self-hosted compiler da019c7

[Paired runtime measurements](selfhost.csv) compare the same seven benchmark programs on Silk modules 87ca37a and the expanded ports. Both used the self-hosted compiler `da019c7` from the accompanying Silk patch at `-O3` on Linux x86-64, logical CPU 2 in a shared VM. The [runner](compare.py) checks the output of every launch, excludes a warmup and alternates the order of 21 pairs. A negative percentage means less time on the candidate.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −15.9% | −19.0% |
| SVG icon | −7.5% | −20.1% |
| CSS cascade | −9.2% | −17.4% |

Of 26 paired medians, 21 were lower. Five were higher, ranging from +0.4% to +4.3%. Each of those five had both positive and negative changes in the middle half of the samples. The largest increase was LLVM ligature shaping. A separate 51-pair repeat for that case measured 237 ns versus 236 ns, a paired median of −0.8%. Direct and LLVM Loom executables each had byte-identical `.text` sections across builds. These results cover specific workloads and cannot guarantee performance across the library.

[The CRDT benchmark](../crdt_sync/#benchmark) compares with the original Silk implementation on six workloads. The [lexer and parser benchmark](../silkjs/bench.silk) measures a fixed JavaScript corpus. Neither is included in the seven-program comparison.

### Compiler comparison

A separate Linux x86-64 experiment built 20 modules with 100 chained arithmetic functions per module and verified the result of each binary. The C counterpart used one translation unit per module. The measurements below are medians of seven rotated runs pinned to logical CPU 2 at Direct `-O0`. Each cold build used a separate empty cache and each warm run repeated the same command. Both compiler builds used LLVM `-O2`. The unmodified build used seed 363, and the patched build used a self-hosted compiler bootstrapped from that seed.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Cold peak RSS |
|---|---:|---:|---:|---:|
| Silk 45dbae8 | 126.28 ms | 1.90 ms | 121.00 ms | 27.96 MiB |
| Silk da019c7 | 123.43 ms | 1.93 ms | 121.56 ms | 28.79 MiB |
| Silk da019c7 in `silk cc` mode | 199.13 ms | 1.78 ms | 193.56 ms | 46.35 MiB |

Warm elapsed time increased by 0.03 ms and cold peak RSS by 0.83 MiB relative to the prior Silk compiler. Hardware instruction counts were unavailable in this VM. This experiment uses direct-file builds and does not measure large package graphs.

## Compiler 28a5f68

Repeating the same 20-module experiment on logical CPU 2 gave the following medians over seven rotated runs. We checked the output of each binary after both builds. Compare rows within this run because VM load changes between experiments.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Warm CPU | Cold peak RSS |
|---|---:|---:|---:|---:|---:|
| Silk 45dbae8 | 166.51 ms | 2.43 ms | 163.04 ms | 2.12 ms | 27.64 MiB |
| Silk 28a5f68 | 146.38 ms | 2.20 ms | 145.48 ms | 2.01 ms | 28.73 MiB |
| Silk 28a5f68 in `silk cc` mode | 195.00 ms | 2.36 ms | 189.08 ms | 2.10 ms | 46.45 MiB |

Cold CPU time fell by 10.8% compared with unmodified Silk. Cold peak RSS increased by 1.09 MiB.

## Earlier port comparison

[Paired runtime measurements](ports.csv) compare [87ca37a](https://github.com/silk-lang/silk-modules/tree/87ca37a309786aead07ea3e0c011d6083ae8602d) with this port on Linux x86-64, Intel Xeon Platinum 8573C, logical CPU 2 in a shared VM. Both checkouts used the Silk-built Silk compiler and stdlib at [4ffc445](https://github.com/silk-lang/silk/tree/4ffc44502c07b5ca75517ee9fde735339448f785) with `-O3`. These seven benchmark programs were unchanged. Each pair runs the same workload in two separate processes. The runner discards one warmup per build, alternates launch order for 21 pairs, and checks for any output differences after removing timings. All output checks passed.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −11.2% | −13.0% |
| SVG icon | −16.9% | −16.3% |
| CSS cascade | −15.0% | −2.6% |

Negative values mean lower runtime. The CSV includes all 26 comparisons, including slower samples. `baseline_ns` and `port_ns` are independent medians. The three percent columns summarize **within-pair** runtime differences, so the median percentage can differ from the ratio of the two independent medians. Font ligatures (+5.4% LLVM) and unchanged Loom children (+5.2% LLVM) had the largest positive paired medians. The middle half of each included improvements as well as slowdowns. Both Loom benchmark executables had identical machine code in their respective `.text` sections across builds. An independent 25-pair LLVM font check measured 221 to 220 ns per ligature run. The data does not establish a general absence of regressions, especially for new paths and platform-specific workloads.

To repeat, use the same compiler in both checkouts. Run `silk task bench all both` in each, then run this command from the candidate directory with Python 3 and a permitted CPU number.

```sh
taskset -c 2 python3 benchmarks/compare.py ../baseline . > comparison.csv
```

[CRDT text](../crdt_text/bench.silk) measures appending and replicating 4,096 edits. [SilkUI](../silkui/bench.silk) measures prefix and seek operations for uniform and variable-height rows. Both workloads are new and excluded from the seven-program comparison. The [JPEG benchmark](../codec/JPEG.md) compares Silk against the original Silk implementation and describes differences in allocation and toolchains.

## Historical snapshot

This snapshot used Silk `72-275ca8f85268` on Linux x86-64, Intel Xeon Platinum 8573C, in a shared VM. It measures the [first six benchmark programs](https://github.com/silk-lang/silk-modules/tree/3aeaa0f) on the same host. It does not compare the original Silk and Silk compilers.

### Runtime at -O3

Each value is the median of three process results after one discarded launch. Lower is better. The two backends ran sequentially, direct first. See [measurements in nanoseconds](runtime.csv). Each benchmark has its own warmup and validation, with the workload and source linked below.

| Workload | Direct | LLVM |
|---|---:|---:|
| [Grid](../layout/bench.silk), initial layout of 26,001 boxes | 8.53 ms | 6.94 ms |
| Grid, relayout after one cell changes | 0.764 ms | 0.628 ms |
| Nested flex, 6,501 boxes | 1.78 ms | 1.37 ms |
| [Noto Serif](../fonts/bench.silk), 26 glyphs with ligatures and kerning | 6.12 µs | 4.84 µs |
| Noto Sans, 23 glyphs with marks and kerning | 17.55 µs | 11.05 µs |
| [SVG](../svg/bench.silk), parse and rasterize one 32 × 32 icon | 210 µs | 134 µs |
| [Loom](../loom/bench.silk), 4,096 unchanged child keys | 42.8 µs | 23.4 µs |
| Loom, rotate one child | 338 µs | 120 µs |
| Loom, reverse all children | 238 µs | 126 µs |
| [Graphics](../graphics/bench.silk), dilation and blur, 256 × 256 | 8.48 ms | 6.32 ms |
| Glyph packing into a 512 × 512 atlas | 1.07 ms | 0.901 ms |
| [CSS](../css/bench.silk), 2,048 responsive links | 22.57 ms | 15.89 ms |

The Loom program times keyed reconciliation. Static HTML output is exercised by `silk task example`. The two font workloads exclude file loading and shaping plan construction.

### Compilation

The [compile CSV](compile.csv) contains **one observation per case**, useful for checking the harness and estimating wait times. These figures are sensitive to host load and compiler startup. A fresh build uses an empty temporary project cache and a new output path. The unchanged invocation immediately repeats the command. Compiler services and the OS page cache can stay warm. Each timing includes compiler launch, the reachable imports of the benchmark program and linking. It excludes execution.

| Benchmark executable | Direct -O0 | LLVM -O0 | Direct -O3 | LLVM -O3 |
|---|---:|---:|---:|---:|
| Layout | 0.91 s | 0.88 s | 2.37 s | 1.80 s |
| Fonts | 3.28 s | 3.15 s | 6.90 s | 6.25 s |
| SVG | 4.59 s | 4.43 s | 11.24 s | 8.90 s |
| Loom diff | 0.70 s | 0.66 s | 1.68 s | 1.27 s |
| Graphics | 3.33 s | 3.39 s | 8.45 s | 6.68 s |
| CSS | 1.21 s | 1.06 s | 3.03 s | 2.40 s |

### Reproduce

From the checkout root, repeat the first command for each runtime sample. The task emits build diagnostics on stderr. In each pair of workloads the direct output comes first. On Linux the measurements used logical CPU 2. Omit `taskset -c 2` on other platforms or choose an available core.

```sh
taskset -c 2 silk task bench all both
taskset -c 2 silk task timings all both > my-compile.csv
```

The newer webfonts, CRDT text and SilkUI benchmarks run under `all` and are outside this historical snapshot.

## PNG packages and color conversion

[Packed pixel benchmark](codec_cpu.silk) compares the original `83b3fce` interfaces with the standalone PNG, RGBA and display decoding packages. Build the same driver in each checkout with compiler `28a5f68`, `-O3` and `--root .`. Add `--cfg translucent` for the alpha sweep. The test verifies every output pixel, including all 256 alpha values in that sweep. The Linux timer measures 48 encodes and 48 decodes of 256 × 128 pixels per process, using caller-provided buffers. These measurements exclude the new allocating entry points.

Each row reports medians over 21 alternating launch pairs pinned to CPU 2. Percentages are medians of the within-pair changes. An initial LLVM opaque decode measurement of +8.9% led to a dedicated RGBA8 loop. The updated encoder uses the standard CRC implementation.

| Samples | Operation | Backend | Previous CPU ms | Current CPU ms | Change |
|---|---|---|---:|---:|---:|
| Opaque | Encode | Direct | 66.409 | 27.273 | −57.2% |
| Opaque | Decode | Direct | 37.887 | 16.215 | −48.3% |
| Opaque | Encode | LLVM | 61.790 | 43.500 | −31.5% |
| Opaque | Decode | LLVM | 43.583 | 33.858 | −24.3% |
| Alpha sweep | Encode | Direct | 74.711 | 42.865 | −44.3% |
| Alpha sweep | Decode | Direct | 39.311 | 24.340 | −37.9% |
| Alpha sweep | Encode | LLVM | 71.465 | 53.573 | −29.4% |
| Alpha sweep | Decode | LLVM | 40.795 | 35.570 | −11.7% |

## Scene animation

[The scene loop](scene_seek.silk) generates the skinned tower and runs 12,000 looping seeks, with morphs and skinning. Compile the same source at the checkout root with `silk --root . --backend=direct -O3 -o scene-seek benchmarks/scene_seek.silk` and repeat for LLVM. The expected checksum is 12727538432316. Times include loading the model.

With Silk 139c4d6, 15 alternating Linux process CPU pairs on logical CPU 2 compared the decoder at e99f3f8 with the public mixer and the optimization for meshes without tangents. Direct went from 247.28 to 214.11 ms, with a median paired change of −14.5%. LLVM went from 85.59 to 80.20 ms, with a paired change of −5.7%. The fixture omits tangents. This improvement does not predict timings for meshes with tangent data.

## React mount and streaming

### Silk modules 13ac8dd with Silk 41fea53

The [90 process samples](react-13ac8dd.csv) compare the original Silk, Silk Direct and
Silk LLVM at `-O3` for the Silk builds. All drivers used logical CPU 3 in
rotating order with the same production React bundle. The first six
rounds overlapped integration builds. The next nine ran after those
builds finished. Each cell reports median process CPU time, including
startup, evaluation and collection. Mount renders 1,000 rows. Stream
mounts 200 rows and performs 200 measured updates.

| Timing | Workload | Original Silk | Silk Direct | Silk LLVM |
|---|---|---:|---:|---:|
| during builds | mount | 634.0 ms | 2,066.8 ms | 1,274.4 ms |
| during builds | stream | 758.4 ms | 2,253.5 ms | 2,130.6 ms |
| after builds | mount | 520.7 ms | 1,383.2 ms | 1,115.5 ms |
| after builds | stream | 426.8 ms | 1,436.2 ms | 1,218.3 ms |

The two Silk builds matched Node on node, element and text counts for
both workloads and a separate 50-row, 500-update run. The streaming
checks also confirmed stable live object and frame counts after
collection. React CPU time remains higher than the original Silk on both backends.
To repeat the second set, run `taskset -c 3 sh silkjs_react/compare.sh --runs 9`
with Silk and the original Silk on the path.

### Earlier VM comparison

The [React driver](../silkjs_react/) uses the pinned upstream bundle. In five rotating same-core trials the VM optimization for comparisons, masks and negated branches reduced process CPU on both workloads. These figures compare the VM before and after the change with the same Date and string support. They include process startup and collection. Each mount built 1,000 rows. The stream used 200 rows and 200 updates. Both matched Node's tree counts.

| Workload | Original Silk | Direct before | Direct after | LLVM before | LLVM after |
|---|---:|---:|---:|---:|---:|
| Mount | 443 ms | 1,429 ms | 1,300 ms | 1,119 ms | 993 ms |
| Stream | 372 ms | 1,545 ms | 1,490 ms | 1,183 ms | 1,114 ms |

Even the faster Silk builds use more than twice the CPU time of the original Silk baseline on these inputs. Mount peak sampled RSS was 80.7 MiB with the original Silk, 97.4 MiB with Direct and 96.8 MiB with LLVM.

### Object and Reflect changes at 279e364

The new Object.keys and Object.is paths passed 467 selected Test262 cases. Against the Silk build before these changes, five alternating pairs put median CPU for streaming React down 3.7% Direct and 6.1% LLVM. The Direct interquartile range crossed zero. Peak streaming RSS fell about 2% on each backend.

In a separate three-run comparison with the original Silk on logical CPU 4, the median process CPU times in milliseconds were as follows. The VM was shared and scheduling varied. Compare columns within the same run.

| Workload | Original Silk | Silk Direct | Silk LLVM |
|---|---:|---:|---:|
| Mount | 652.68 | 1,896.95 | 1,417.82 |
| Stream | 428.14 | 1,624.84 | 1,283.12 |

Streaming RSS was 40.42 MiB in the original Silk, 40.24 MiB in Direct and 39.73 MiB in LLVM. React CPU time remains a performance gap on both backends.

## Offline motion export

[Silk](shutter.silk) and [the original Silk](shutter_original.silk) each blend 16 pairs of opaque black and white frames at 256 × 128. Every result pixel must be (188, 188, 188, 255). The timing includes allocating output and inspecting every channel. It excludes PNG encoding.

After warmup, 15 rotating rounds on logical CPU 2 produced median process CPU times of 201.77 ms in the original Silk release, 141.20 ms in Silk Direct and 111.07 ms in Silk LLVM. Silk used 139c4d6 with `-O3`. The original Silk used 0.1.0-dev.122 with the unmodified `lib/gfx/modules/motion/src/offline_export.silk` and `graphics-codec` from f87d615. Place the original Silk driver and upstream source in a package's `src/` as `main.silk` and `offline_export.silk`, and link the codec under the alias `codec`.

This case benefits from the cached transfer function for opaque channels. Translucent frames and other resolutions can have different costs.

## Loom sibling reconciliation

The 4,096-child [benchmark](../loom/bench.silk) checks retained keys, minimal move counts and insertion targets. In 31 alternating process CPU pairs against 87ca37a at `-O3` on logical CPU 2, unchanged lists bypassed plan allocation and ordered runs extended the longest stable subsequence directly. Silk 4115144 built both versions.

| Reconciliation | Direct median | Direct paired IQR | LLVM median | LLVM paired IQR |
|---|---:|---:|---:|---:|
| Unchanged | −88.0% | −89.2 to −86.7% | −81.9% | −83.4 to −81.1% |
| Rotate by one | −48.6% | −52.1 to −45.6% | −27.0% | −32.7 to −24.0% |
| Reverse | −4.8% | −8.9 to +0.4% | −3.6% | −9.5 to +1.7% |

For reversal the middle half of the samples crossed zero on both backends. The tests also compare all five-element permutations with an independent quadratic subsequence calculation.

## Mixed text and combining marks

For mixed text, the general shaper now reuses nominal ASCII glyph IDs and classes from the face plan. Substitution and positioning still run on the entire buffer. Compared with the implementation at 51e895c, the 31 paired CPU medians for the marks workload fell by 8.5% Direct and 18.0% LLVM. The ligature workload changed by +1.7% and −3.5% respectively, with both interquartile ranges crossing zero. Each run checked the expected glyph checksum and total advance. This comparison used Silk 4115144 at `-O3` on logical CPU 2.

## Resolving contextual colors

[The color program](color_program.silk) resolves a nested sRGB mix against 8,192 changing RGBA inputs. It compares a prepared expression with calling `parseColorWithCurrent` for every element. In 15 alternating runs on logical CPU 2 at `-O3`, median elapsed time fell from 9.71 to 1.28 ms Direct and 7.07 to 0.48 ms LLVM. All four results had the same weighted sum of 67,425,919,496,210,496. The prepared timing excludes the initial compile. This measures repeated use of one expression.

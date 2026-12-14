# Vel module benchmarks

## Current results

[Latest paired runtime data](latest.csv) compares 87ca37a with the expanded ports on Linux x86-64, logical CPU 2 in a shared VM. Both used Vel a2ac953 and `-O3`. The [runner](compare.py) discarded a warmup, alternated launch order, checked every output and recorded 21 pairs per workload. The graphics entries use 31 new pairs after the atlas optimization. Negative percentages indicate shorter times.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −14.8% | −15.5% |
| SVG icon | −9.0% | −19.5% |
| CSS cascade | −8.8% | −18.8% |
| Atlas packing | −70.3% | −70.5% |

Of 26 paired medians, 20 were lower, one rounded to zero and five were higher by 0.1–5.6%. All five increases had interquartile ranges crossing zero. LLVM Loom rotation, the largest increase, measured +2.9% in an additional 31-pair run. [The repeat data](repeats.csv) includes those LLVM Loom runs and the graphics rerun. The earlier unoptimized atlas measured +3.9% on LLVM. Linking shelf endpoints now lets allocation skip incompatible rows without scanning every tile. Two separate 100,000-operation comparisons against the original allocator matched every position, slot and generation on Direct and LLVM.

[Picking](../gfx/engine/bench/) still has a measurable gap against Silk. Scalar geometry queries took 62.42 ms of user CPU versus 21.14 ms. A separate Vel row API took 22.94 ms versus a 20.08 ms Silk scalar reference. [UI text](../silkui/TEXT.md) covers Latin workloads and an Arabic checksum difference. [The native UI renderer](../graphics/ui_renderer/) has software Vulkan measurements without a matching Silk benchmark. These are separate comparisons from the seven shared Vel benchmark programs.

### Compiler costs

A separate seven-round measurement used the 20-module workload described below. Each Vel compiler used LLVM at `-O2` and compiled the workload with Direct at `-O0`. Results are medians. The same driver compiled the C translation units in `vel cc` mode.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Cold peak RSS |
|---|---:|---:|---:|---:|
| Vel 45dbae8 | 145.86 ms | 2.12 ms | 141.46 ms | 27.86 MiB |
| Vel a2ac953 | 142.03 ms | 1.98 ms | 140.10 ms | 28.78 MiB |
| C via a2ac953 | 200.58 ms | 2.19 ms | 196.98 ms | 46.33 MiB |

Peak memory for the cold Vel build rose by 0.92 MiB. This workload does not measure large package graphs or link-time optimization.

## Runtime measurements at Vel 05c6267

[These measurements](selfhost-05c6267.csv) compare Vel modules 7b7809f against 87ca37a on Linux x86-64. Both used the same compiler, standard library and optimization level (`-O3`). [The paired runner](compare.py) pinned both executables to logical CPU 2 in a shared VM. It discarded a warmup, reversed order on alternate pairs, and checked all outputs across 21 pairs. Lower is faster.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −12.8% | −22.1% |
| SVG icon | −8.5% | −17.7% |
| CSS cascade | −9.0% | −19.5% |

Of 26 paired medians, 16 fell, one rounded to zero and nine rose by 0.1–3.7%. All nine increases had interquartile ranges crossing zero. The measurements do not rule out regressions.

[CRDT timings and checksums](crdt-05c6267.csv) compare the seeded editor benchmark against the pinned Silk source with [a clock reporting change](crdt-clock.patch) to avoid millisecond truncation. All six checksums matched. In 33 rounds both Vel backends had lower medians on all six workloads. For example, 50 checkouts took 64.056 ms in Silk, 37.866 ms with Vel Direct, and 33.168 ms with Vel LLVM.

[WebGPU](../gpu/bench/compare.py) compared CPU nanoseconds per frame against the original Silk release executable using Dawn, Mesa 25.0.7 Lavapipe Vulkan and two software rasterizer threads. Five pairs of five frames passed the output checks. Vel to Silk median ratios were 0.915 for draws, 0.963 for writes, 0.932 for binds, 1.312 for 10,000 rectangles and 0.896 for 100,000 rectangles. The 10,000-rectangle case changed direction over seven pairs of 15 frames. It measured 54,540 ns in Vel and 62,667 ns in Silk, ratio 0.870. The shared VM showed considerable variance. These software Vulkan numbers do not characterize discrete GPU performance.

The compiler comparison below was repeated with Vel 05c6267. Median cold elapsed time was 149.79 ms versus 150.77 ms on 45dbae8 and 226.43 ms for C. Cold CPU time increased from 146.39 ms to 147.94 ms, peak memory from 27.61 to 28.84 MiB, and warm elapsed time from 2.21 ms to 2.46 ms. C used 217.94 ms of cold CPU, 46.33 MiB peak memory and 2.40 ms warm elapsed.

## Self-hosted compiler da019c7

[Paired runtime measurements](selfhost.csv) compare the same seven benchmark programs on Vel modules 87ca37a and the expanded ports. Both used the self-hosted compiler `da019c7` from the accompanying Vel patch at `-O3` on Linux x86-64, logical CPU 2 in a shared VM. The [runner](compare.py) checks the output of every launch, excludes a warmup and alternates the order of 21 pairs. A negative percentage means less time on the candidate.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −15.9% | −19.0% |
| SVG icon | −7.5% | −20.1% |
| CSS cascade | −9.2% | −17.4% |

Of 26 paired medians, 21 were lower. Five were higher, ranging from +0.4% to +4.3%. Each of those five had both positive and negative changes in the middle half of the samples. The largest increase was LLVM ligature shaping. A separate 51-pair repeat for that case measured 237 ns versus 236 ns, a paired median of −0.8%. Direct and LLVM Loom executables each had byte-identical `.text` sections across builds. These results cover specific workloads and cannot guarantee performance across the library.

[The CRDT benchmark](../crdt_sync/#benchmark) compares with the Silk implementation on six workloads. The [lexer and parser benchmark](../silkjs/bench.vel) measures a fixed JavaScript corpus. Neither is included in the seven-program comparison.

### Compiler comparison

A separate Linux x86-64 experiment built 20 modules with 100 chained arithmetic functions per module and verified the result of each binary. The C counterpart used one translation unit per module. The measurements below are medians of seven rotated runs pinned to logical CPU 2 at Direct `-O0`. Each cold build used a separate empty cache and each warm run repeated the same command. Both compiler builds used LLVM `-O2`. The unmodified build used seed 363, and the patched build used a self-hosted compiler bootstrapped from that seed.

| Compiler | Cold elapsed | Warm elapsed | Cold CPU | Cold peak RSS |
|---|---:|---:|---:|---:|
| Vel 45dbae8 | 126.28 ms | 1.90 ms | 121.00 ms | 27.96 MiB |
| Vel da019c7 | 123.43 ms | 1.93 ms | 121.56 ms | 28.79 MiB |
| Vel da019c7 in `vel cc` mode | 199.13 ms | 1.78 ms | 193.56 ms | 46.35 MiB |

Warm elapsed time increased by 0.03 ms and cold peak RSS by 0.83 MiB relative to the prior Vel compiler. Hardware instruction counts were unavailable in this VM. This experiment uses direct-file builds and does not measure large package graphs.

## Earlier port comparison

[Paired runtime measurements](ports.csv) compare [87ca37a](https://github.com/silk-lang/vel-modules/tree/87ca37a309786aead07ea3e0c011d6083ae8602d) with this port on Linux x86-64, Intel Xeon Platinum 8573C, logical CPU 2 in a shared VM. Both checkouts used the Silk-built Vel compiler and stdlib at [4ffc445](https://github.com/silk-lang/vel/tree/4ffc44502c07b5ca75517ee9fde735339448f785) with `-O3`. These seven benchmark programs were unchanged. Each pair runs the same workload in two separate processes. The runner discards one warmup per build, alternates launch order for 21 pairs, and checks for any output differences after removing timings. All output checks passed.

| Workload | Direct paired median | LLVM paired median |
|---|---:|---:|
| Grid edit | −11.2% | −13.0% |
| SVG icon | −16.9% | −16.3% |
| CSS cascade | −15.0% | −2.6% |

Negative values mean lower runtime. The CSV includes all 26 comparisons, including slower samples. `baseline_ns` and `port_ns` are independent medians. The three percent columns summarize **within-pair** runtime differences, so the median percentage can differ from the ratio of the two independent medians. Font ligatures (+5.4% LLVM) and unchanged Loom children (+5.2% LLVM) had the largest positive paired medians. The middle half of each included improvements as well as slowdowns. Both Loom benchmark executables had identical machine code in their respective `.text` sections across builds. An independent 25-pair LLVM font check measured 221 to 220 ns per ligature run. The data does not establish a general absence of regressions, especially for new paths and platform-specific workloads.

To repeat, use the same compiler in both checkouts. Run `vel task bench all both` in each, then run this command from the candidate directory with Python 3 and a permitted CPU number.

```sh
taskset -c 2 python3 benchmarks/compare.py ../baseline . > comparison.csv
```

[CRDT text](../crdt_text/bench.vel) measures appending and replicating 4,096 edits. [SilkUI](../silkui/bench.vel) measures prefix and seek operations for uniform and variable-height rows. Both workloads are new and excluded from the seven-program comparison. The [JPEG benchmark](../codec/JPEG.md) compares Vel against the original Silk implementation and describes differences in allocation and toolchains.

## Historical snapshot

This snapshot used Vel `72-275ca8f85268` on Linux x86-64, Intel Xeon Platinum 8573C, in a shared VM. It measures the [first six benchmark programs](https://github.com/silk-lang/vel-modules/tree/3aeaa0f) on the same host. It does not compare the Silk and Vel compilers.

### Runtime at -O3

Each value is the median of three process results after one discarded launch. Lower is better. The two backends ran sequentially, direct first. See [measurements in nanoseconds](runtime.csv). Each benchmark has its own warmup and validation, with the workload and source linked below.

| Workload | Direct | LLVM |
|---|---:|---:|
| [Grid](../layout/bench.vel), initial layout of 26,001 boxes | 8.53 ms | 6.94 ms |
| Grid, relayout after one cell changes | 0.764 ms | 0.628 ms |
| Nested flex, 6,501 boxes | 1.78 ms | 1.37 ms |
| [Noto Serif](../fonts/bench.vel), 26 glyphs with ligatures and kerning | 6.12 µs | 4.84 µs |
| Noto Sans, 23 glyphs with marks and kerning | 17.55 µs | 11.05 µs |
| [SVG](../svg/bench.vel), parse and rasterize one 32 × 32 icon | 210 µs | 134 µs |
| [Loom](../loom/bench.vel), 4,096 unchanged child keys | 42.8 µs | 23.4 µs |
| Loom, rotate one child | 338 µs | 120 µs |
| Loom, reverse all children | 238 µs | 126 µs |
| [Graphics](../graphics/bench.vel), dilation and blur, 256 × 256 | 8.48 ms | 6.32 ms |
| Glyph packing into a 512 × 512 atlas | 1.07 ms | 0.901 ms |
| [CSS](../css/bench.vel), 2,048 responsive links | 22.57 ms | 15.89 ms |

The Loom program times keyed reconciliation. Static HTML output is exercised by `vel task example`. The two font workloads exclude file loading and shaping plan construction.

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
taskset -c 2 vel task bench all both
taskset -c 2 vel task timings all both > my-compile.csv
```

The newer webfonts, CRDT text and SilkUI benchmarks run under `all` and are outside this historical snapshot.

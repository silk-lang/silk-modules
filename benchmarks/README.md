# Vel module benchmarks

## Port comparison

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

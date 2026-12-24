# React first render and streaming

[This driver](main.silk) ports the [SilkJS React workload](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/bench/react) to the Silk SilkJS VM. The production React 19.3.1 and react-reconciler 0.34.0 bundle runs unchanged. Host operations count elements and text nodes. The benchmark excludes layout and painting.

Use the trusted upstream checkout at revision f87d615. No npm installation or rebuild is needed. The bundle stays in its original checkout. Its SHA-256 digest is 36de4f7d0106df2be861dc59c04fef3b909d3284feb1fa0818256f210949dc93. [tests.py](tests.py) verifies the digest before running that code. On Linux the driver needs the SQLite runtime library. It uses no browser or Node runtime to render. The differential tests use Python 3 and Node.

~~~sh
cd silkjs_react
bench=../../modules/silkjs/modules/engine/bench/react
silk build --backend=direct -O3
exe="$PWD/.silk-cache/out/silkjs-react-bench"
"$exe" mount "$bench/dist/bundle.js" 1000
"$exe" stream "$bench/dist/bundle.js" 200 200
python3 tests.py "$bench/dist/bundle.js" --full
python3 "$bench/run.py" --engine "Silk=$exe" --runs 3
~~~

Repeat with --backend=llvm. Omitting --full runs two small workloads. [compare.sh](compare.sh) copies the original engine and benchkit to a temporary directory and builds the release driver there. It also builds both Silk drivers at -O3, verifies their counters against Node and runs a [rotating comparison](compare.py). It requires a local original Silk compiler on PATH. The standalone release build uses --ignore-silk-version for the original Silk dev.122. Supply an absolute SILK_DRIVER path to reuse an existing release binary.

~~~sh
SILK=/absolute/path/to/silk sh compare.sh --runs 5
~~~

## Measurement boundaries

The process reads the bundle and appends a small host callback. The compile measurement includes creation of the VM and runtime bootstrap. Evaluation runs top-level initialization. The mount measurement ends immediately after React's synchronous commit. The driver requires exactly 54 nodes per message and one root. It collects before streaming, applies 20 warmup updates, collects again and then times the requested number of updates. A full collection every 32 measured ticks is included in streaming time. After streaming it counts reachable objects and frames again and unmounts the root. On glibc the driver asks the system allocator to return idle pages.

Live counts refer to the tracing collector's reachable pool entries. Resident memory is measured from /proc/self/statm on Linux. The VM has no young generation, independent arena accounting or portable bytecode image for applications. The upstream table leaves those entries empty. There is no bytecode image mode. The driver does not drain queued work after a synchronous commit.

## Verified workloads

On x86-64 Linux, direct and LLVM builds at -O3 matched Node's counters on the following runs.

| Mode | Messages | Measured ticks | Host elements | Text nodes |
| --- | ---: | ---: | ---: | ---: |
| Mount | 1,000 | 0 | 33,001 | 21,000 |
| Stream | 200 | 200 | 6,601 | 4,200 |
| Stream | 50 | 500 | 1,651 | 1,050 |

The streaming tests also compare live object and frame counts after warmup and after the last update. Neither count grew for either workload. These checks cover one application with the no-op host. They do not prove compatibility for arbitrary React applications or a bound on a single synchronous execution.

## Comparison with the original Silk

A Linux x86-64 run used the original Silk dev.122 release driver with LTO and both Silk backends at -O3. These are medians of five trials per workload. The comparison rotated all five processes, including two earlier Silk binaries retained for a before-and-after measurement. The host had four CPUs shared with concurrent builds. Process CPU is the sum of child user and system time from getrusage. Process times include program startup, warmup where applicable, the measured work, collection and teardown. The application columns use the internal clocks for cold mount through commit and the mean of 200 measured updates. Resident memory is the maximum of phase samples in each process.

| Workload | Driver | Process CPU ms | Process wall ms | Cold mount ms | Update µs | Sampled peak MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 mount | Original Silk | 761 | 1,987 | 1,468 | — | 80.7 |
| 1,000 mount | Silk direct | 3,164 | 6,205 | 4,787 | — | 138.0 |
| 1,000 mount | Silk LLVM | 2,093 | 4,083 | 3,289 | — | 137.6 |
| 200 × 200 stream | Original Silk | 744 | 2,354 | — | 5,034 | 40.4 |
| 200 × 200 stream | Silk direct | 3,488 | 7,622 | — | 26,375 | 51.4 |
| 200 × 200 stream | Silk LLVM | 2,585 | 7,612 | — | 25,998 | 50.9 |

The optimized Silk builds still consume more CPU and memory than the original Silk in both workloads. The shared host's scheduling and clock speeds vary substantially. These timings do not establish small differences between backends.

The earlier Silk builds used a 48-byte property slot and dispatched argument initialization, many named property operations and all case comparisons individually. The new implementation uses a 32-byte slot, bounded constructor capacity hints, direct argument initialization, combined bytecode operations, dense integer jump tables and fewer visits to primitive values during tracing. The same application bundle and host checks were used throughout.

| Workload | Backend | Earlier CPU ms | Current CPU ms | CPU reduction | Earlier sampled peak MiB | Current sampled peak MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 mount | direct | 4,485 | 3,164 | 29.4% | 195.4 | 138.0 |
| 1,000 mount | llvm | 3,119 | 2,093 | 32.9% | 194.9 | 137.6 |
| 200 × 200 stream | direct | 4,939 | 3,488 | 29.4% | 64.6 | 51.4 |
| 200 × 200 stream | llvm | 3,701 | 2,585 | 30.2% | 64.2 | 50.9 |

The collector retains pool capacity between calls. It can keep idle pages until VM teardown. The comparison script builds the current Silk code. To include a prior version, pass its driver binaries to compare.py alongside the current binaries and the original Silk.

## Follow-up on VM storage

A three-pair CPU comparison against the preceding VM implementation used the same bundle, workload sizes and optimized compiler on Linux. Reusing VM storage reduced median CPU time on the 1,000-item mount by 6.8% on Direct and 4.8% on LLVM, and on the 200 × 200 stream by 2.2% and 3.5%. Sampled peak RSS fell by 5.8% and 5.9% on mount and 3.8% on both streaming runs. The small sample and shared machine limit precision. The gap to the original Silk remains open.

## JIT

`SILKJS_JIT=1` installs the `silkjs_jit_front` JIT before the bundle runs (x86-64 only).
`SILKJS_JIT_THRESHOLD=N` compiles a function on its Nth call (default 2), and
`SILKJS_JIT_VERBOSE=1` prints each compile and refusal to stderr. Results are the same as
without it. On Dec 17 it compiled about 33 functions of the mount phase and was not faster:
median process CPU, 11 runs, stream 200x200 was 945 ms with the JIT and 842 ms without, and
mount 1000 was about even. Most React functions are refused because they create closures.

# React first render and streaming

[This driver](main.vel) ports the [SilkJS React workload](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/bench/react) to the Vel SilkJS VM. The production React 19.3.1 and react-reconciler 0.34.0 bundle runs unchanged. Host operations count elements and text nodes. The benchmark excludes layout and painting.

Use the trusted upstream checkout at revision f87d615. No npm installation or rebuild is needed. The bundle stays in its original checkout. Its SHA-256 digest is 36de4f7d0106df2be861dc59c04fef3b909d3284feb1fa0818256f210949dc93. [tests.py](tests.py) verifies the digest before running that code. On Linux the driver needs the SQLite runtime library and PCRE2-8 for regular expressions used in bundle startup. It uses no browser or Node runtime to render. The differential tests use Python 3 and Node.

~~~sh
cd silkjs_react
bench=../../modules/silkjs/modules/engine/bench/react
vel build --backend=direct -O3
exe="$PWD/.vel-cache/out/silkjs-react-bench"
"$exe" mount "$bench/dist/bundle.js" 1000
"$exe" stream "$bench/dist/bundle.js" 200 200
python3 tests.py "$bench/dist/bundle.js" --full
python3 "$bench/run.py" --engine "Vel=$exe" --runs 3
~~~

Repeat with --backend=llvm. Omitting --full runs two small workloads. [compare.sh](compare.sh) copies the original engine and benchkit to a temporary directory and builds the release driver there. It also builds both Vel drivers at -O3, verifies their counters against Node and runs a [rotating comparison](compare.py). It requires a local Silk compiler on PATH. The standalone release build uses --ignore-silk-version for Silk dev.122. Supply an absolute SILK_DRIVER path to reuse an existing release binary.

~~~sh
VEL=/absolute/path/to/vel sh compare.sh --runs 3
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

## Comparison with Silk

A Linux x86-64 run used the original Silk dev.122 release driver with LTO and both Vel backends at -O3. These are medians of three trials per workload, rotating process order. The host had four CPUs shared with concurrent builds. Process CPU is the sum of child user and system time from getrusage. Process times include program startup, warmup where applicable, the measured work, collection and teardown. The application columns use the internal clocks for cold mount through commit and the mean of 200 measured updates. Resident memory is the maximum of phase samples in each process.

| Workload | Driver | Process CPU ms | Process wall ms | Cold mount ms | Update µs | Sampled peak MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 mount | Silk | 542 | 552 | 424 | — | 80.7 |
| 1,000 mount | Vel direct | 4,989 | 8,405 | 5,116 | — | 195.4 |
| 1,000 mount | Vel LLVM | 3,463 | 3,894 | 2,812 | — | 194.9 |
| 200 × 200 stream | Silk | 759 | 1,487 | — | 2,989 | 40.4 |
| 200 × 200 stream | Vel direct | 4,713 | 8,751 | — | 24,997 | 64.6 |
| 200 × 200 stream | Vel LLVM | 3,673 | 10,912 | — | 32,224 | 64.2 |

The Vel interpreter consumes more CPU and memory than Silk in both workloads. Total elapsed time varied substantially between trials, especially during streaming. The direct driver measured 19,508–49,620 µs per update. The results are unsuitable for comparing small differences in wall time. Compact property handles and literal capacity hints reduced sampled peak memory during mount from about 294 MiB in an earlier Vel build to about 195 MiB. The collector keeps its object pool capacity for reuse between calls. It can retain idle pages until VM teardown.

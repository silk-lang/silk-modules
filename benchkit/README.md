# benchkit

This package ports the Linux measurement core of [SilkJS benchkit](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/benchkit). Add a local dependency on this directory for `import benchkit`. The library and executable currently target 64-bit Linux.

```sh
cd benchkit
silk run --backend=direct -O3 -- 5 /bin/echo same --next /usr/bin/printf 'same\n'
sh tests.sh
```

The first argument gives the round count. Separate commands with `--next`. Supply a path to each executable. Each child receives its argument vector directly via `execve`, with `LC_ALL=C`, `TZ=UTC` and `PATH=/usr/bin:/bin`. Run trusted programs from a single-threaded parent. Each round rotates the starting command. Any nonzero exit or difference in stdout fails the comparison. The first failing program's stderr goes to stderr.

The JSON report lists the commands in input order. For each metric it includes samples in round order and the median, rounded down for even-length series. Wall time spans fork through wait. CPU time combines user and system time from Linux `wait4`. Peak RSS is in KiB. Minor and major faults are counts. A line containing `compute_ns N` on stderr supplies an optional guest time, or zero when absent. Temporary streams prevent pipe backpressure. Keep child output modest because the parent reads both streams into memory after the child exits.

`measure` exposes the same data with the captured streams and normalized exit status. `median` sorts its input slice in place. `parseU64` and `numberAfter` parse nonnegative decimal integer fields.

[The SilkJS comparison](../silkjs_wasi_bench/compare.sh) exercises both native backends and both WebAssembly hosts. CPU pinning can be supplied by running the harness under `taskset`. This port omits the upstream automatic package installation, idle-host and build checks, engine provisioning, timeouts, Octane and Bun-specific report suites. The harness inherits stdin and the working directory. It does not sandbox commands or enforce time limits.

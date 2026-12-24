# SilkJS fixed-work benchmark

This is the [SilkJS WASI benchmark](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/bench/wasi) port. [main.silk](main.silk) embeds the unmodified `fib.js` and `closures.js` macros from the sibling upstream `engine/bench/macro` directory at f87d615. [The test script](../silkjs_wasm/tests.sh) compares those bytes when a modules checkout is available. Set `SILKJS_MACRO` to override the directory.

Each invocation creates a fresh VM and times parsing, compilation and execution with a monotonic clock. The VM captures the final console output in memory. The runner compares that text with the expected checksum before reporting success. This includes VM setup and in-memory console formatting in the measured interval, while the upstream timer excludes realm setup and uses the completion value. Host writes and process startup are excluded from `compute_ns`.

```sh
sh silkjs_wasm/build.sh
build/silkjs-wasm/silkjs-wasi-bench-native-direct fib
node --no-warnings silkjs_wasm/run.mjs build/silkjs-wasm/silkjs-wasi-bench-wasi.wasm closures
ROUNDS=5 sh silkjs_wasi_bench/compare.sh
```

The expected stdout lines are `fib checksum 75025` and `closures checksum 27300000`. The runner writes `compute_ns N` on stderr. Unknown workloads exit with status 2. See [the build guide](../silkjs_wasm/) for requirements.

## Comparison

[benchkit](../benchkit/) rotates command order and retains all samples under `build/silkjs-wasm/{fib,closures}.json`. A five-round Linux x86-64 run on a shared host with Node 24.19.0 produced these medians. CPU time includes the entire process and, for guests, Node startup and WebAssembly compilation.

| Execution | fib CPU ms | closures CPU ms | fib RSS KiB | closures RSS KiB |
| --- | ---: | ---: | ---: | ---: |
| Native Direct | 107.4 | 163.7 | 1188 | 7844 |
| Native LLVM | 74.0 | 104.5 | 1188 | 7652 |
| Direct Wasm under Node | 329.1 | 523.1 | 40740 | 58096 |
| LLVM WASI under Node | 361.2 | 568.5 | 43368 | 59596 |

The two guest adapters use different allocation and host-call implementations. These figures compare whole command configurations. They do not isolate compiler output or establish parity with the original Silk.

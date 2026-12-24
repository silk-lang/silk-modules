# SilkJS on WebAssembly

The [upstream engine guest](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/bench/wasm) uses a freestanding 32-bit engine and an adapter to WASI. This port runs the [Silk SilkJS compiler and VM](../silkjs/) inside both guests. The same [script command](main.silk) builds natively on Linux. It accepts a file or `-e CODE` / `--eval CODE`. Scripts get `print`, `console.log`, `performance.now()` and `scriptArgs`. For file input the first element is the guest path. Eval starts with the first argument after the source string.

## Build and run

Run from the repository root with Silk, Node 24, Python 3 and Zig on PATH. Set `SILK`, `NODE` or `ZIG` to an absolute executable path when needed. The scripts use the engine source directory as the compiler module root. Set `OUT` to choose another output directory.

```sh
sh silkjs_wasm/build.sh
sh silkjs_wasm/tests.sh
node --no-warnings silkjs_wasm/run.mjs build/silkjs-wasm/silkjs-wasm-direct.wasm -e 'print(6*7)'
node --no-warnings silkjs_wasm/run.mjs build/silkjs-wasm/silkjs-wasm-wasi.wasm -e 'print(scriptArgs)' hello
sh silkjs_wasi_bench/compare.sh
```

The optional build arguments `direct`, `wasi`, `native-direct`, `native-llvm` select any subset of outputs. Each build also produces [the fixed-work benchmark](../silkjs_wasi_bench/).

- **Direct** emits freestanding wasm32. [The Node harness](run.mjs) provides libc-style imports, memory allocation with block reuse, a monotonic clock, entropy and the one selected input file. It passes JS source bytes to the guest VM.
- **LLVM** emits freestanding wasm32 object units. Zig links them with wasi-libc and [the argument adapter](host.c) to create a standalone WASI Preview 1 command with an 8 MiB stack. The Node runner preopens the selected file's parent as `/input`. Use trusted guests. With another WASI host, preopen only the necessary script directory and use the guest path. For example, `wasmtime run --dir ./scripts::/input -W max-wasm-stack=8388608 build/silkjs-wasm/silkjs-wasm-wasi.wasm /input/test.js`.
- **Native** builds the command as a Linux executable using either backend.

The tests cover upstream JS macro results, script files spanning multiple input chunks, argument handling, eval, clocks, randomness, syntax failures, missing files and usage errors. The Node harness expects the output names used by the build for file mode. The engine is subject to its normal JS feature limits plus a 200 million instruction budget. It buffers console output in memory. Wasm guests share the native build’s Silk regular-expression engine. The larger QuickJS shell option set, module graph loading, REPL and reference QuickJS build are outside this command.

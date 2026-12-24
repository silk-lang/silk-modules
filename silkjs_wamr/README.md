# SilkJS WebAssembly

This optional package links the pinned WAMR interpreter and the upstream SilkJS native glue. The regular SilkJS engine has no WAMR dependency. The [runtime package](runtime/) connects the provider to the SilkJS event loop and SQLite. Build from the repository root with a Silk compiler that supports native link flags in tasks.

```sh
python3 silkjs_native/prepare.py wamr
cd silkjs_wamr
silk run --backend=direct
silk run --backend=llvm -O3
cd runtime
silk run --backend=direct
silk run --backend=llvm -O3
```

[The native build](tasks.silk) needs `libsilkjs_wamr.a`, libm and pthreads. Add the same flags to your executable, adjusting the archive path to your package. [The event-loop example](runtime/tasks.silk) adds the runtime's SQLite and OpenSSL dependencies.

## Embedding

For a standalone VM, prepend `silkjs_wamr.SOURCE` to an ES module before parsing, then create `Realm.open(allocator)` and call `realm.run(&mut vm)`. This installs the JS API via the `__silkWasm` provider. Each realm belongs to one VM on one thread. The run helper closes the realm when script execution returns, including errors. Use `setPollBudget` to limit the number of WAMR interpreter polls when executing guest code. JS instruction limits are separate.

[WasmRuntime.build](runtime/lib.silk) takes the same entry information as a SilkJS module and installs the WebAssembly prelude before the application. `turn` retains the realm for future callbacks. `run` drains the loop and returns the exit code.

For a combined host use `Runtime.buildWithBuiltins` and include `{ "", "", silkjs_wamr.SOURCE }` in the builtins array. [The combined CLI](../silkjs_runtime/native.silk) shows the extension list for all native providers. Register each capability on every turn, including startup. Keep the same realm across turns and call `realm.close()` on completion or error. For example, inside the turn loop with an existing HTTP provider use

```silk
var slots: [2]Extension = {
  { silkjs_wamr.HOST, &mut realm },
  { "__http", &mut http }
}
var stage = try runtime.turnWithExtensions(16,slots[..])
```

## Implemented behavior

* `WebAssembly.validate`, module compilation and reflection, custom sections, instantiation, start functions, exports, imports and traps. `compile` and `instantiate` use the VM's Promise support and perform compilation synchronously.
* i32, i64 BigInt, f32, f64, references, multi-value calls, nested JS imports, exception tags and callback exception propagation.
* Globals, tables, memory and shared memory. `memory.buffer` retains the native backing directly. Nonshared growth detaches the old buffer. A shared buffer keeps its previous length while subsequent getters return the grown range. `read(offset,count)` and `write(offset,bytes)` support plain arrays even in a bare VM. The module compiler accepts byte arrays and VM-backed buffers and views.
* Native handles, JS imports and external references stay rooted until the realm closes. Every invocation is released after converting its results. Buffers can outlive the realm via a separate native backing lease. Long-running hosts should account for realm-lifetime retention. The raw [ABI](sys.silk) requires callers to respect native ownership and handle kinds.

* `WebAssembly.Suspending` and `promising` retain the actual interpreter invocation, including live guest locals, cross-module frames, exception handlers and SIMD values. Each promise settlement resumes only its matching invocation, including when several calls share one Promise.
* The native CLI supports JS string builtins, imported string constants, streamed Response validation, module and shared memory cloning, blocking atomic waits, worker termination and VM deadlines. Streaming snapshots each byte chunk before the next read, then compiles the assembled binary. Worker module clones carry compile options and bytes. Memory clones share a native backing through retained worker leases.

The combined CLI includes the [WASI host](../silkjs_wasi/). The standalone realm retains its native handles until shutdown. A bare VM has limited Promise and typed-array support. The combined CLI can route nested host callbacks to other providers. VM contexts share an engine and some intrinsics. They provide distinct WebAssembly constructors and exception brands for trusted code and offer no security isolation.

[The upstream runner](tests.py) verifies the original fixtures by SHA-256 and runs all ten WebAssembly suites with forced GC available. It includes the full Wasm32 and Memory64 address tests, which reserve virtual memory and touch only selected pages. Run it from the repository root with `python3 silkjs_wamr/tests.py /path/to/silkjs-native /path/to/modules/silkjs/modules/runtime/tests`. The [native runtime matrix](../silkjs_runtime/native_tests.sh) also runs these checks when `SILKJS_RUNTIME_TESTS` points to the fixture directory.

After editing [the JavaScript adapter](wasm.js), run `python3 silkjs_wamr/embed.py` and `(cd silkjs_runtime && silk run --target silkjs-native-image)` to refresh both consumers.

[The standalone checks](main.silk) use [generated fixtures](fixtures.silk) derived from the upstream `wasm-fixtures.cjs` builder, interrupt and realm tests, and the WASI reactor binary. The reactor only needs exported memory and its initializer. Regenerate with `node fixtures.cjs /path/to/modules/silkjs/modules/runtime/tests`. Running the checked-in tests needs neither Node nor an external assembler.

The i64 boundary check also covers truncation of values exceeding 64 bits. A forced collection between calls checks reachability of exported handles, JS import callbacks and external references. All 31 checks passed at `-O3 --cfg allocChecks` with direct and LLVM. The original 29 standalone checks passed on x86-64 Linux with the direct backend, direct with `--cfg allocChecks`, direct at `-O3` and LLVM at `-O3`. The [runtime test](runtime/main.silk) passed on direct and LLVM at `-O3`. It checks that a guest function can run on a later event-loop turn with data from SQLite, and that writes through a Uint8Array and WebAssembly memory reach the same backing. It also checks ArrayBuffer and SharedArrayBuffer prototypes and nonshared view detachment on growth.


## Call and validation performance

Synchronous exports taking up to two arguments avoid materializing a JS
arguments object. The dispatch path checks the operation and handle type
before reading optional arguments. Successful default-option validation can
reuse one exact byte snapshot per realm, capped at 4096 bytes. Shared
memory and custom options bypass reuse. The external-view test checks
mutation through an alias, restoration and detachment.

[benchmark.py](benchmark.py) accepts the upstream runtime tests directory,
a baseline native binary and a candidate binary. It alternates process
order ten times, drops one warmup from each process and checks the results.
The table reports median CPU milliseconds from 30 samples on x86-64 Linux.
Both versions used the same runtime snapshot and `-O3 --cfg allocChecks`.
The baseline used the WAMR bindings from `ff26f1e`.

| Workload | Direct before | Direct after | LLVM before | LLVM after |
|---|---:|---:|---:|---:|
| 10,000 exported calls | 35.01 | 15.89 | 34.31 | 15.62 |
| 10,000 JS import round trips | 46.47 | 24.16 | 46.11 | 23.25 |
| 60,000 memory buffer length reads | 92.63 | 76.83 | 70.66 | 62.16 |
| 3,000 validations of the same feature probe | 10.19 | 4.32 | 9.95 | 3.43 |

These timings apply to these call paths and repeated validation. They do
not measure cold compilation of distinct modules.

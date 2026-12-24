# SilkJS native addons

This package ports [the SilkJS Node-API host](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/napi) to the Silk VM. A small shared library exposes the C ABI for dynamically loaded `.node` libraries. [Silk](lib.silk) maps their operations to actual VM values. No external Node process is involved. [The C bridge](native/bridge.c) handles dynamic loading, producer threads and the optional libuv loop.

**Only enable this for trusted applications and addons.** Native code runs with all permissions of the host process. Neither JavaScript step limits nor VM file capability flags restrict its OS access.

## Build and run

The default provider and fixture build works offline with a C compiler and the checked-in headers. Run these commands in this directory.

~~~sh
sh build.sh
silk run --target tests
silk run --target tests --backend=llvm -O3
~~~

For the full CLI, first prepare the dependencies for [silkjs-native](../silkjs_runtime/README.md). Then run the following commands.

~~~sh
(cd ../silkjs_runtime && silk build --target silkjs-native -O3)
sh runtime_tests.sh
SILKJS_NAPI_PROVIDER="$PWD/../build/napi/libsilknapi.so" \
  ../silkjs_runtime/.silk-cache/out/silkjs-native \
  -e 'console.log(require("../build/napi/registration.node").registration)'
~~~

Set `SILKJS_NAPI_PROVIDER` only for the process that needs it. On macOS the filename ends in `.dylib`. The loader supports CommonJS, including extension and directory lookup, ES module default imports, and fresh loads via `process.dlopen(module, filename)`. Deleting `require.cache[filename]` creates a new addon environment on the next require. Computed paths ending in `.node` must be relative or absolute. Bare package names require the ordinary static module graph.

Linux addons using `uv_*` symbols or `napi_get_uv_event_loop` need the optional libuv build. The first command downloads and verifies the libuv 1.51.0 source archive. Build products and its license are left under `../build/napi`.

~~~sh
sh build-uv.sh
LIBUV=1 sh build.sh
LIBUV=1 sh runtime_tests.sh
~~~

## Fatal reports

Rebuild the provider with `sh build.sh` to enable `napi_fatal_error`
reports. The optional bridge hook keeps a thread-local copy of the output
path and worker ID. When `process.report.reportOnFatalError` is enabled,
the [Silk writer](fatal_report.silk) writes fatal location, message, process
and thread IDs, and peak RSS before the provider aborts. A fixed-size buffer
keeps the JavaScript VM out of the fatal path. The report records why
the JavaScript heap cannot be sampled. Older providers keep their existing
behavior without the hook.

Run the original fatal addon test on Linux from this directory. The test
intentionally aborts child processes and disables their core dumps.

~~~sh
tests=../../modules/silkjs/modules/runtime/tests
sh build.sh
cc -std=c11 -O2 -shared -fPIC -Iinclude "$tests/fixtures/napi/diagnostic-fatal.c" -o ../build/napi/diagnostic-fatal.node
sh ../silkjs_runtime/process_tests.sh .silk-cache/out/silkjs-native "$tests" "$PWD/../build/napi/libsilknapi.so" "$PWD/../build/napi/diagnostic-fatal.node"
~~~

## Embedding

Create one `Realm.open(allocator, providerPath)` per VM, before creating the runtime. Pass `Builtin { "", "", napi.SOURCE }` to `Runtime.buildWithBuiltins` and `Extension { napi.HOST, &mut realm }` on every `turnWithExtensions`. Keep the realm on the owner thread. Destroy the VM before closing the realm so no views into addon memory survive unloading. For bare VM use see [tests.silk](tests.silk). Install the SilkJS binary prelude before the addon prelude. Bare VM users must call `napiPump()` on the owner thread until it returns false and provide a Promise implementation for deferred values. The full runtime schedules turns and drains microtasks automatically.

## Coverage and limits

- The generator reads the [pinned Node headers](include/source.json) with `NAPI_VERSION=10`. Run `python3 generate.py` after changing those headers or [bootstrap.js](bootstrap.js). The ABI uses 64-bit slots. Tests ran on x86-64 Linux. macOS remains unverified. V8-only and unsupported version registrations are rejected.
- [VM tests](tests.js) exercise original registration, values, lifetime and threadsafe fixtures plus [interop](fixtures/interop.c). They check a million-element native Int32Array, standalone collection and callbacks after sweep, Unicode, strings with embedded NULs, symbol identity, classes, descriptors, wrapping, exception identity, native script execution, references, scope checks, shared and detached byte views, and 2,000 producer-thread calls. External strings are copied and finalized immediately. Native buffers share VM-accessible memory. Multi-byte arrays use native indexed access.
- [CLI tests](runtime_tests.sh) run the original registration/reload/rejection script and check deferred resolution and rejection, per-load instance isolation and 2,000 promise-driven producer handshakes. The libuv variant also checks nested callback scopes, fatal exception handlers, work cancellation races, bounded queues, abort disposal, 128 callbacks from a native thread, blocked-producer teardown and cleanup hook order. If Node 24 or newer is available, the test script also compares BigInt and weak reference results with Node. Both direct and LLVM builds at `-O3` passed these tests.
- [Weak references](weak.cjs) are checked at turn boundaries when JS calls `napiCollect()` or, with the native CLI flag `--expose-gc`, `global.gc()`. The trace includes VM roots, queued JS callbacks and strong addon references. Unreachable object refs clear before finalizers run, including cyclic objects. Local symbols can become unreachable when the last property key is removed. Registered symbols stay live. A busy producer or asynchronous work item defers the check until a later request. The multi-provider runtime skips full heap collection. A standalone VM can use unsafe `realm.collect(&mut vm, roots)` between turns with all non-addon roots to run finalizers and collect the heap. This requires an idle addon. The raw `realm.roots()` list conservatively pins all current handles.
- Finalizers also run in reverse registration order at shutdown. Scope nesting and single escape are checked. The host reuses deleted reference slots and compacts transient handles between idle calls. Open scopes, pending promises, active producers and async work defer compaction. Addons must use `napi_ref` for values that outlive a call. A 20,000-call stress test verifies that retained references survive compaction and that fewer than 2,048 handles remain after the final thread callback. JS values held only inside an unrelated native extension are outside this reachability model. Do not request a weak pass while another provider retains untraced JS values.
- [BigInt conversions](bigint.cjs) preserve arbitrary native limb counts and report signed and unsigned 64-bit loss flags. The VM stores larger values as interned limbs, so a value can cross back through JavaScript before conversion. Date construction falls back to a timestamp wrapper in VMs without Date. Constructor detection uses the receiver prototype. Some coercions, invalid-argument statuses and exception handling differ from Node.
- Async work uses pthreads. Thread-safe callbacks are delivered in bounded groups on the owning VM thread. The optional libuv build uses a real loop per addon. The bridge does not implement worker-thread isolates, async_hooks or AsyncLocalStorage propagation. Live native handles must be closed during cleanup. The scheduler uses immediate turns while referenced native work is active. Throughput and memory parity with the original Silk implementation have not been established.

The five original addon C fixtures and registration script retain the [SilkJS license](LICENSE.silkjs). Node headers and provenance are under [include](include/).

To exercise the upstream addon sources as well, set `SILKJS_RUNTIME_TESTS`
to the absolute path of `modules/silkjs/modules/runtime/tests` when running
`runtime_tests.sh`. The harness compiles the addon fixtures and starts the
selected CLI in fresh processes. The thread-safe function test checks
teardown, abort, worker finalization and 2,000 promise checkpoints.

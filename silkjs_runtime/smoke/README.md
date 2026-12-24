# Embedded SilkJS hosts

Both executables load a bundled ES module and CommonJS helpers, expose a host callback, drain its microtask and drive three timer turns. The host fixes the environment and working directory before starting the VM. Each program intentionally exits with status 3.

* `embed_smoke` uses `silkjsNoSqlite`. It checks missing APIs, including the errors returned by dynamic imports of unavailable modules. The only reachable packages beyond the application are `silkjs_runtime` and `silkjs`.
* `embed_smoke_wamr` uses `silkjsNativePrelude`. It checks WebAssembly, compression, TypeScript, TLS, HTTP/2, inspection, crypto, SQLite, workers and WASI restrictions. The host grants network access. An optional Node-API provider is loaded only when `SILKJS_NAPI_PROVIDER` is set. Use trusted applications and providers only. Native code runs with all permissions of the embedding process.

The native host seeds a memory directory under `/embed-smoke`. SQLite opens an in-memory connection and saves committed changes as database images through the same virtual file API. The test checks both the visible bytes and a second connection after closing the first. This adapter is intended for one connection per file. It serializes the whole database on writes and does not implement file locking or WAL sharing. Normal disk-backed databases use SQLite directly.

From this directory, run `python3 check.py --core-only` for the minimal host. Prepare the [native archives](../../silkjs_native/) and [nghttp2](../../silkjs_http2/) before running both hosts. The Linux harness uses GNU nm to check ordinary and dynamic symbols and builds the [Node-API provider](../../silkjs_napi/) if needed.

~~~sh
python3 check.py --backend direct --opt 0
python3 check.py
~~~

The full command runs Direct and LLVM at optimization levels 0 and 3 with allocation checks. Set `SILK` to an absolute compiler path when it is outside PATH. The visible transcript follows the original Silk embedding test. The Silk host uses the runtime's bytecode prelude and bundled module resolution. It does not relocate a serialized guest heap.

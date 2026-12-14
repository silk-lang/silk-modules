# Embedded SilkJS hosts

Both binaries execute the same bundled ES module, CommonJS helpers, host addition callback, microtask, three event turns and exit listener. They intentionally exit with status 3. Each supplies its own environment and working directory before starting the VM.

* `embed_smoke` enables the `silkjsNoSqlite` build flag. The only reachable packages beyond the application are `silkjs_runtime` and `silkjs`. Disk reads are denied and the filesystem and OS builtins are omitted. A caller requesting SQLite gets a build diagnostic before starting the runtime.
* `embed_smoke_wamr` includes the native providers for WebAssembly, TLS, crypto, HTTP/1, HTTP/2, TypeScript, SQLite and inspection. The script runs a WebAssembly function on a SQLite result, hashes a string and tests binary writes and asynchronous reads. Its flat directory is in memory. Paths outside the directory cannot read or change host files through this interface.

Run `python3 check.py --core-only` for the first host. Prepare the [native archives](../../silkjs_native/) and [nghttp2](../../silkjs_http2/) before running `python3 check.py` for both. The Linux check uses GNU nm on ordinary and dynamic symbols. Set `VEL` to an absolute compiler path when it is outside PATH.

The Silk host also tests module image relocation, missing modules, workers, process and WASI restrictions, native addon loading and other library combinations. These portions of its transcript remain open. The checked transcript covers read-only assignment for supplied environment keys. Adding new keys and deleting keys still differ from the Silk platform.

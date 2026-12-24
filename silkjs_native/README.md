# Optional native SilkJS packages

The [ordinary CLI](../silkjs_runtime/) uses system libraries. The optional
`silkjs-native` target also registers the [HTTP parser](../silkjs_llhttp/),
[HTTP/2 memory sessions](../silkjs_http2/), [crypto provider](../silkjs_openssl/), [TLS](../silkjs_tls/), [inspector](../silkjs_inspector/),
[TypeScript parser](../silkjs_amaro/) and [WebAssembly interpreter](../silkjs_wamr/) in the same VM. All providers
stay registered during scheduled callbacks. A synchronous callback may use
other services. Re-entry through a cycle of active services is rejected.

## Linux x86-64 build

Use Python 3.12+, Git, curl, a C compiler, ar, tar, shasum and the
[SQLite prerequisites](../silkjs_sqlite/README.md). Run from the checkout
root with the patched compiler on PATH. The comparison test uses Node 24.

```sh
python3 silkjs_native/prepare.py -j 4 openssl wamr amaro
sh silkjs_http2/prepare.sh
(cd silkjs_runtime && silk build --target silkjs-native --backend=llvm -O3)
silkjs_runtime/.silk-cache/out/silkjs-native -p "require('crypto').hash('sha256','abc')"
sh silkjs_runtime/native_tests.sh
```

The Python helper reads the pinned [the original Silk tree](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/native)
via `git archive`. It defaults to a sibling `../modules` clone or fetches
the revision into the build cache. Set `--modules PATH` to select a checkout
containing the pinned commit. The helper uses the selected revision's
patches, generated headers and native build lists, verifies SHA-256 for
both downloaded and cached archives and builds PIC static archives.
Set `CC` and `AR` to select executables. The optional archives stay under
`build/` alongside upstream license files. No system libraries are replaced.

| Component | Source | Package check |
|---|---|---|
| OpenSSL 3.5.4 | Release, generated headers and native build lists | `(cd silkjs_openssl && silk run)` |
| Amaro 1.1.11 | Vendored, hash-verified Wasm asset | `(cd silkjs_amaro && silk run)` |
| WAMR 2.4.5 | Patched runtime and pinned SIMDe | `(cd silkjs_wamr && silk run)` |
| nghttp2 1.66.0 | Release archive | `(cd silkjs_http2 && silk run)` |
| llhttp 9.4.3 | Vendored C sources and license | `(cd silkjs_llhttp && silk run)` |
| Brotli 1.2.0 | Pinned sources and patched decoder | `silk run --target compression-pinned-tests` |

For Brotli, run `python3 silkjs_native/prepare.py brotli` first. The stream
tests also use system zlib and Zstandard. This target is independent of
the native CLI.

Local Silk packages expose public symbols through their facade. A final
executable still specifies its C sources, include paths and link flags.
See [the combined target](../silkjs_runtime/tasks.silk). The native CLI has
the same access to files and environment as the ordinary CLI. Only run
trusted programs. The raw HTTP providers supply protocol primitives.
Node's HTTP servers, TLS sockets, a full crypto module and asynchronous
native worker dispatch remain open.

`silk build --target silkjs-silk-http` in [silkjs_runtime](../silkjs_runtime/)
substitutes the [Silk HTTP/1 parser](../silkjs_http/) for llhttp. Both
combined executables expose `require('_http_common').HTTPParser`.

For the [Silk crypto](../silkjs_crypto/) and HTTP/1 and [HTTP/2](../silkjs_h2/) implementations
use `silk build --target silkjs-silk`. This target skips the optional archives.
The base CLI still uses system SQLite and OpenSSL for HTTPS.

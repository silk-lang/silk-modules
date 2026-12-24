# Node compression

The `silkjs_zlib` package connects [native streams](../native_compression/)
to [SilkJS](../silkjs_runtime/). Both `require('zlib')` and `import` from
`node:zlib` work in the native CLI. The module exports sync and callback
functions, constructors, stream factories, CRC-32, constants and status codes.
It supports zlib, raw DEFLATE, gzip, auto-detecting Unzip, Brotli and
Zstandard. Stream operations include flush, params, reset, dictionaries,
size pledges, chunking, drain and close. The web adapters handle gzip,
deflate, deflate-raw and Brotli.

## Build and verify

Follow the [native host prerequisites](../silkjs_native/). System zlib
can produce different compressed bytes. The optional archive uses the
[Node 24.22.3 x64 build inputs](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/zlib-differential)
selected by the original Silk's differential harness. Use Linux x86-64 with SSSE3, a C
compiler, ar, Python 3 and curl. The helper verifies every downloaded or
cached file and stores the license and static archive in `build/native/`.
For offline builds pass `--source path/to/node/deps/zlib` from the
matching Node revision. Set `CC` and `AR` to select tools.

Run from the checkout root with Node 24.22.3 on PATH. Earlier Node 24
releases differ on concatenated Zstandard frames and truncated input.

```sh
python3 silkjs_zlib/prepare.py
(cd silkjs_runtime && silk build --target silkjs-native --backend=direct -O3 --cfg nodeZlib)
python3 silkjs_zlib/check.py silkjs_runtime/.silk-cache/out/silkjs-native \
  --modules ../modules --max-steps 200000000 --zstd
python3 silkjs_zlib/bench.py node silkjs_runtime/.silk-cache/out/silkjs-native
```

For Zstandard bytes that match Node 24 and the original (zstd 1.5.7,
where system packages ship other releases), build Node's bundled copy too
and add `--cfg nodeZstd`:

```sh
python3 silkjs_zlib/prepare_zstd.py
(cd silkjs_runtime && silk build --target silkjs-native --backend=direct -O3 --cfg nodeZlib --cfg nodeZstd)
```

Repeat with `--backend=llvm`. System builds omit the archive step and
`--cfg nodeZlib`, then pass `--system-zlib` to the comparison. The large
JS fixture generators require a higher instruction budget than the CLI
default. The tests use the pinned SilkJS behavior, stream byte digest,
three fuzz and cross-codec programs. `--zstd` adds the upstream codec
workloads, excluding the separate HTTP fetch test. The extra ESM test
covers nonzero-offset DataView input, a modified dictionary, chained web
streams, and failures on trailing or truncated data. The benchmark reports
median child CPU time including startup, plus individually timed wall
throughput. Each process handles 32 MiB per operation. Pin the runner to
one CPU to reduce noise.

## Embedding

Use a `zlib.Codecs.make(allocator)` instance per realm, a builtin record
`{ "zlib", zlib.MEMBERS, zlib.SOURCE }` and a host slot
`{ zlib.HOST, &mut codecs }`. Include this slot on every turn.
Each codec owns a copy of its immutable dictionary and parameters.
It borrows the exact input view only during the native call and grows
the future ArrayBuffer directly. No JS pointer survives an operation.
Close or end each stream. Abandoned handles live until the host drops.
Callbacks run on the next tick. Compression work currently executes on
the event-loop thread, so large calls can delay other jobs. This package
does not provide worker-pool dispatch or AsyncLocalStorage propagation.
The stream classes implement a subset of Node Transform. SilkJS provides
[Blob and byte streams](../silkjs_blob/) in the core runtime. Compression
uses those constructors or host-provided equivalents. The core Response
adapter provides a byte reader for compressed bodies. The full Fetch API
remains outside the adapter's scope.

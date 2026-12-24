# Blob and File

SilkJS installs `Blob` and `File` as globals and exports both alongside
`resolveObjectURL` from `node:buffer`. `URL.createObjectURL` uses OS randomness
for a version 4 UUID. Resolution creates a fresh Blob backed by the same
immutable data. Revoking the URL leaves existing Blobs usable. Each runtime
keeps its own URL registry.

The Silk storage layer copies incoming buffers and views at their exact byte
offsets. Composition and slicing share immutable ranges. `bytes()` and
`arrayBuffer()` return independent copies. The stream reads one memory part
at a time, preserving the boundaries used by Node 24. `textStream()` maintains
UTF-8 decoder state between reads. The byte stream adapters are shared with
[web compression](../silkjs_zlib/) and available via `node:stream/web`.

`fs.openAsBlob` obtains metadata through the regular file capability check.
Disk reads validate the file size and nanosecond component of the modification
time against the open descriptor. A slice reads its own byte range. Disk
streams request at most 64 KiB per pull and keep a descriptor across pulls.
Cancellation, completion, a failed read or runtime teardown closes it.
Readers abandoned mid-stream can retain a descriptor until teardown.
The virtual mount uses its existing file table and checks for size changes.

[Structured cloning](../silkjs_clone/) creates independent wrappers over
immutable Blob and File data. A direct clone of an `openAsBlob` result
raises `ERR_INVALID_STATE`. Slices and composed Blobs retain their metadata
checks when cloned. The core `Response` adapter reads Blob, stream and byte
bodies as bytes, text, JSON or a Blob.

## Verification

From this directory, use Node 24.22.3 and build each runtime separately.

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && silk build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 check.py ../silkjs_runtime/.silk-cache/out/silkjs --upstream --modules ../../modules
done
```

The local test runs offline and emits 63 records. `--upstream` downloads
[Node's test-blob.js](https://github.com/nodejs/node/blob/e63cab040c09d43ceef8cb35508c40044614e906/test/parallel/test-blob.js).
Use `--fixture PATH` to supply a local copy instead. `--modules` selects
[SilkJS filesystem tests](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/fs-public-smoke.cjs).
The harness checks both source hashes, runs selected public API blocks
verbatim, and checks callback counts. Direct and LLVM matched Node on the
63 records and the selected blocks with 143 and 42 checks respectively.
The embedding smoke test covers file URLs on the virtual mount.

## CPU measurements

```sh
python3 bench.py --baseline 1582fd65867d9324b08cbac940979ac06b1be857 --rounds 31 ./direct ./llvm
```

The baseline loads the previous zlib Blob adapter from Git into the same
runtime. The harness alternates process order and verifies the checksum of
each workload. Values below are median CPU milliseconds for 128 iterations,
including startup, on one Linux x86-64 core at `-O3 --cfg allocChecks`.
The source Blob has two 128 KiB parts.

| Operation | Previous Direct | Direct | Previous LLVM | LLVM |
| --- | ---: | ---: | ---: | ---: |
| Compose | 53.94 | 26.96 | 59.37 | 26.18 |
| Slice | 27.92 | 9.90 | 34.77 | 12.43 |
| Read ArrayBuffer | 28.45 | 27.57 | 29.73 | 29.94 |
| Drain stream | 36.10 | 36.23 | 42.50 | 42.66 |

Read and stream times varied across runs. The largest slowdown in these
medians was 0.7%. Construction and slicing avoid repeated bulk copies.

## Scope

The stream adapters cover byte readers, Uint8Array BYOB reads, writable
sinks, piping and async iteration. Full stream backpressure, buffer transfer
on BYOB reads, worker transport, Fetch and native
inspection formatting remain open. File reads are synchronous within each
pull. The VM's ordinary buffer limit applies when materializing an entire
Blob. Rebuild both [runtime images](../silkjs_runtime/README.md#startup-and-measurements)
after changes to `bootstrap.silk`.

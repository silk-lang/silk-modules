# Streaming compression

The optional `native_compression` package implements the streaming codec operations of [SilkJS](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/compress/src/ext/compression_native.silk). It shares the eleven [mode numbers](../compression/) with the complete-buffer package. A stream owns its native context and borrows its dictionary and parameter slice. Moving the stream preserves the native context address. Writes use the caller's buffers directly.

This port was tested on x86-64 Linux. Link with `-lz -lzstd -lbrotlienc -lbrotlidec`. Install zlib, Zstandard and Brotli development libraries with the Brotli shared dictionary API (1.1 or later). Run the optional tests from the checkout root.

```sh
silk run --target compression-stream-tests --backend=direct
silk run --target compression-job-tests --backend=llvm -O3 --cfg allocChecks
```

## Synchronous writes

1. Open a stream with `Stream.open(mode, Config.defaults(), dictionary, parameters)`. An empty string and empty parameter slice select no dictionary or extra options. The parameter keys are the upstream codec identifiers. For example, Zstandard uses 100 for compression level.
2. Pass disjoint buffers to `stream.write(input, output, flush)`. Use a nonempty destination. Flush 0 continues a stream. Obtain the final operation with `var finish = stream.finish()` before calling `write`. This yields 4 for the zlib family and 2 for Brotli and Zstandard.
3. Check `step.status` for zero. Read the first `step.written` bytes of output and advance the input by `step.consumed`. When `step.again` is set, resubmit the unconsumed suffix with fresh output space and the same flush. A finished stream can have trailing input. Set `Config.strict` to reject trailing data. Gunzip and Unzip support concatenated gzip members in permissive mode. Zstandard recognizes additional frames and skippable headers.
4. Use `reset()` for a new stream. The original options and any Zstandard size pledge are restored. Dropping a stream releases its resources. Explicit `close()` is idempotent.

`params` changes the level and strategy for zlib and raw deflate and can write pending output. For gzip it leaves the initial options in effect. `setPledgedSize` applies to a Zstandard encoder before input. `Step.writeHeader` writes the five little-endian result words. `versions()` reports the linked libraries. The [tests](tests.silk) include one-byte input fragments, output buffers of one to seven bytes, dictionary round trips, split frame boundaries and invalid inputs.

## Background work

[compressionJobs](../integration/compression_jobs.silk) in the root facade adapts codecs to the existing [work pool](../silkui/pool.silk). Use `Work.make` with a thread-safe allocator that outlives the pool and pending operations. `setInput` copies a chunk once. `submit` transfers ownership of the stream and both reusable buffers until `wait()` returns the work. On a partial write, resubmit the work without replacing the input. Read the result with `step()`, `bytes()` and `remaining()`. Cancellation before execution returns `.None`. Running native calls finish normally. A wake handle can notify an event loop. See the [integration test](../integration/compression_tests.silk).

The worker currently accepts basic configuration and size pledges. Use the synchronous API for borrowed dictionaries and extra parameter slices. The [Node zlib binding](../silkjs_zlib/) implements JavaScript handles, callbacks, scoped ArrayBuffer access and native error message conversion. Its callback API schedules codec operations on the event loop. Worker dispatch and snapshot accounting remain separate. For Node-compatible DEFLATE bytes see the optional Chromium build in that package.

## Command-line workloads

* [Zstandard encoder and decoder](zstd/README.md) include compatible
  environment options, API traces and C and the original Silk comparisons.
* [zlib differential tests](zlib_differential/README.md) cover fixed
  streaming call sequences, the original codec benchmark and the
  optional libdeflate-backed `Checksum` CRC-32 provider.

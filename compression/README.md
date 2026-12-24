# Complete-buffer compression

The `compression` package uses Silk’s `std.compress` implementations. It exposes checksums, encoders and decoders, and the complete-buffer operations corresponding to [SilkJS compression modes](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/silkcompress/src/ext/compression_silk.silk). No system codec libraries are required.

`process(alloc, mode, input, output)` returns a result with the number of bytes written. Supply disjoint buffers, choose an output budget before allocating, and discard output after failure. The mode numbers match the SilkJS executor.

| Mode | Encode | Decode |
|---|---|---|
| zlib | 1 Deflate | 2 Inflate |
| gzip | 3 Gzip | 4 Gunzip |
| raw DEFLATE | 5 DeflateRaw | 6 InflateRaw |
| gzip or zlib | | 7 Unzip |
| Brotli | 8 BrotliEncode | 9 BrotliDecode |
| Zstandard | 10 ZstdEncode | 11 ZstdDecode |

`Unzip` selects gzip by its two-byte signature and otherwise expects zlib. Raw, zlib and gzip inflate report `InvalidData` for malformed streams and short output buffers. Brotli decoding uses the allocator for temporary storage. The Zstandard decoder can use unused destination space as literal scratch. The standard library encoders for Brotli and Zstandard currently write stored or repeated runs. Compression ratio and output bytes can differ from SilkJS.

Use the typed functions directly when the format is known.

- `deflateRaw`, `deflateZlib`, `deflateGzip`, `encodeBrotli`, `encodeZstd` return `Result<usize, EncodeError>`.
- `inflateRaw`, `inflateZlib`, `inflateGzip` return `Option<usize>`. These require full input consumption. Gzip accepts concatenated members. `inflateZlibMember(input, output, &mut consumed)` reads one stream and permits trailing data.
- `decodeBrotli(alloc, input, output)` and `decodeZstd(input, output)` return `Result<usize, DecodeError>`.
- `crc32(bytes)` and `adler32(bytes)` compute checksums. For multiple buffers call `crc32Update(previous, bytes)` starting at zero or `adler32Update(previous, bytes)` starting at one.

[The consumer example](../examples/packages/src/main.silk) round-trips gzip. Run `silk task check compression both` and `silk task optimized compression both` to test all modes. For incremental flush, parameter updates, dictionaries or background jobs, see [streaming compression](../native_compression/).

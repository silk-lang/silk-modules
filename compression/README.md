# DEFLATE, zlib and gzip

Allocation-free decompression in Vel for a complete in-memory stream. The decoder uses the caller's output as its history window. Only small fixed-size Huffman tables and code lengths live on the stack. No native zlib installation is required.

```vel
import compression

fn main() -> i32 {
  // A raw DEFLATE stored block containing "hi".
  data: [7]u8 = { 1, 2, 0, 253, 255, 104, 105 };
  out: [2]u8 = {};
  n := match compression.inflateRaw(data[..], out[..]) {
    .Some(count) => count,
    .None => { return 1; },
  };
  if (n != 2 || out[0] != 104 || out[1] != 105) return 2;
  return 0;
}
```

All three functions take `(input: &[u8], output: &mut [u8])` and return `Option<usize>`. On success, use the first `n` bytes of the output. Check that length against the file format's declared size when decoding a PNG image or WOFF table. On failure, discard the output, which may have been partially written before validation failed.

| API | Checks |
| --- | --- |
| `inflateRaw` | One RFC 1951 stream. Stored, fixed and dynamic Huffman blocks, canonical trees, bounded length and distance copies. |
| `inflateZlib` | RFC 1950 method, header check bits, declared window size and Adler-32 trailer. |
| `inflateGzip` | One or more RFC 1952 members. Optional extra, filename, comment and header CRC fields, separate history per member, CRC-32 and ISIZE trailers. |

The full input must be consumed. Trailing bytes, truncated streams, invalid encodings, undersized output and preset dictionaries return `.None`. Choose a reasonable output limit before allocating. The one-shot API provides no streaming, dictionary negotiation or compression.

`crc32(bytes)` computes reflected IEEE CRC-32 and `adler32(bytes)` computes Adler-32. To process several buffers, use `crc32Update(previous, bytes)` starting at zero or `adler32Update(previous, bytes)` starting at one.

Run `vel task check compression both` and `vel task optimized compression both` from the repository root. Tests include overlapping back-references, empty distance trees, malformed code-length repeats, truncated input, concatenated members, optional gzip fields and checksum errors.

Adapted from [silk.compress.inflate](https://github.com/silk-lang/silk/blob/293548fac42eb400ead2dd9d18bdd6932312835d/stdlib/silk/compress/inflate.silk) and [silk.compress.checksum](https://github.com/silk-lang/silk/blob/293548fac42eb400ead2dd9d18bdd6932312835d/stdlib/silk/compress/checksum.silk). See [LICENSE](LICENSE).

## Moving to the standard library

The pinned Vel release predates [std.compress](https://github.com/silk-lang/vel/tree/16a1d646cf9edc217b113d2309fbba90e0f70bf4/stdlib/compress). The current `mod.vel` matches that implementation byte for byte. Once the standard library ships it, this module can become a single re-export without changes in the PNG, sprite or WOFF libraries.

```vel
pub import std.compress { crc32, crc32Update, adler32, adler32Update, inflateRaw, inflateZlib, inflateGzip }
```

# PNG and JPEG decoding

Use `codec.sniff(data)` to distinguish PNG, JPEG and unknown signatures. See [JPEG decoding and metadata](JPEG.md) and [color management and orientation](COLOR.md). `codec.orient(width, height, orientation, src, dst)` applies all eight EXIF orientations to disjoint packed pixel buffers. Unknown values copy the original. Orientations 5–8 exchange width and height.

Separate Silk packages provide [owned images](../rgba_image/), [PNG](../png_codec/), [JPEG](../jpeg/) and [sRGB decoding](../image_codec/). The original direct-file and workspace APIs remain available.

## Raw PNG

A Silk port of [the original Silk's PNG decoder](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/codec/src/png_decode.silk). It uses its own [zlib decoder](../png_codec/decoder.silk), which accepts and rejects exactly the streams that `std.compress.inflateZlib` does but resolves short codes with one table lookup and copies matches eight bytes at a time, slicing-by-eight CRC-32 for files of 16 KiB or more, and the [graphics](../graphics) module's premultiplied pixel format.

## Round trip

```silk
import codec
import graphics.png

fn main() -> i32 {
  var src: [2]u32 = { 0xff0000ffU, 0x40201080U }
  var bytes: [90]u8 = {}
  var dst: [2]u32 = {}
  var scratch: [9]u8 = {}
  if (!png.encodePixels(2, 1, src, bytes)) return 1
  if (!codec.decode(bytes, dst, scratch)) return 2
  if (dst[0] != src[0] || dst[1] != src[1]) return 3
  return 0
}
```

For arbitrary inputs, call `codec.inspect(bytes)` to get an `Option<Info>`. It checks framing, CRCs, dimensions, chunk order, animation controls and required buffer sizes. A successful inspection leaves compressed streams and sample validation for decoding.

Supply exactly `info.pixelCount` words and a separate workspace of `info.scratchSize` bytes to `codec.decode`. The output is row-major premultiplied `0xRRGGBBAA`. Failure returns `false` and leaves the pixel buffer intact. The workspace may change. The decoder uses caller storage throughout. A single IDAT chunk is read directly from the input. Multiple data chunks are joined in the workspace.

## Coverage and limits

- All standard PNG color types and legal depths, packed samples, all five filter modes, transparency keys, palette alpha and Adam7 interlacing.
- APNG returns the first animation frame over transparent pixels on the full canvas. The decoder checks later frame controls and chunk CRCs. It skips decompression of subsequent frames and a separate fallback image. `info.frames` is zero for a static PNG.
- `info.gamma` and `info.chromaticities` preserve PNG integer units. `info.srgbIntent` contains the rendering intent. For an embedded ICC profile, `codec.decodeProfile(bytes, out)` returns the number of decompressed bytes in `.Some` or `.None` if absent, invalid or too large. Color conversion and ICC interpretation are left to the caller.
- The input limit is 256 MiB and the canvas limit is 2²⁶ pixels. For files with an ICC profile, the workspace recommendation includes a 16 MiB minimum because PNG omits the uncompressed profile size. A smaller workspace works if both the image data and the profile fit individually. Inflated profiles exceeding 16 MiB are rejected.

## Verification

Run `silk task check codec both` from the repository root. [Tests](tests.silk) cover the encoder round trip, truncation at every byte, undersized buffers, a split zlib header, gamma and ICC metadata. [Independent original Silk fixtures](vectors.silk) verify 33 valid images byte-for-byte and reject 27 malformed images plus every strict prefix of another image. These include invalid palette indices, corrupt checksums, excess inflation and bad APNG frame controls.

Run `python3 codec/check_vectors.py ../modules` from the repository root to compare each embedded input, expected pixel and dimension with the pinned original Silk files. The script also loads the original profile-size limit case from the original Silk checkout and runs all 33 valid and 29 invalid cases with allocation checks under both optimized backends. Set `--silk /path/to/silk` to choose a compiler. See [codec tests by upstream file](UPSTREAM.md).

## Comparison with the original Silk

[The comparison script](compare.py) decodes the same generated PNGs with the original Silk's `png.decode` and Silk's `png_codec.decodeOwned`. All outputs were identical. Median milliseconds per decode, on the host and settings described in the [JPEG notes](JPEG.md#comparison-with-silk):

| Input (512 by 384) | Original Silk LLVM | Silk LLVM -O3 | Silk direct -O3 |
|---|---:|---:|---:|
| 8-bit gray | 2.332 | 1.074 | 0.855 |
| 8-bit RGB | 4.136 | 1.464 | 1.737 |
| 8-bit RGBA | 5.769 | 2.996 | 3.565 |
| 16-bit gray | 2.990 | 2.423 | 3.024 |
| Palette | 2.126 | 1.066 | 1.490 |
| Noisy RGB, level 9 (499 KB) | 5.109 | 2.235 | 3.352 |
| RGBA with an iCCP chunk, raw samples | 6.815 | 4.408 | 5.071 |

Before the dedicated zlib decoder, the noisy image took 6.06 ms with Silk LLVM, so the decoder was slower than the original Silk on high-entropy data.

# Display-ready colors and orientation

Import `codec.icc` to decode to row-major premultiplied sRGB `0xRRGGBBAA`. These entry points adapt [the original Silk's image decoding](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/codec/src/decode.silk) and [ICC conversion](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/codec/src/icc.silk). The raw PNG and JPEG decoders remain available for callers that manage color separately.

## Decode an image

Use `codec.sniff(data)` to choose between the two entry points. Both require caller-owned, disjoint slices. The output must hold exactly the number of pixels in the encoded canvas. Failure returns `false` and leaves the output untouched. Temporary buffers can change.

### PNG and APNG

```silk
import codec
import codec.icc
import graphics.png

fn main() -> i32 {
  var src: [2]u32 = { 0xff0000ffU, 0x40201080U }
  var data: [90]u8 = {}
  var dst: [2]u32 = {}
  var scratch: [9]u8 = {}
  if (!png.encodePixels(2, 1, src, data)) return 1
  if (!icc.decodeSrgb(data, dst, scratch)) return 2
  if (dst[0] != src[0] || dst[1] != src[1]) return 3
  return 0
}
```

For arbitrary inputs, use `codec.inspect(data)` to obtain `pixelCount` and `scratchSize`, as for [raw PNG decoding](README.md). `icc.decodeSrgb(data, pixels, scratch)` decodes the first displayed frame. An embedded iCCP profile takes precedence. An sRGB chunk retains the original samples. Otherwise gAMA sets the transfer curve and cHRM supplies the white point and RGB primaries. Missing components default to sRGB. Chromaticities use Bradford adaptation to D50. If no color information is present, conversion is skipped.

The decoder parses the file once. `codec.decodeWithMetadata` places the decompressed profile at the beginning of the workspace and decodes the image in the remaining space. If only one fits at a time, the decoder reuses the full workspace and inflates the validated profile again after decoding the pixels.

### JPEG

```silk
import codec.icc
import codec.jpeg
import codec.jpeg_decode

fn display(data: &[u8], pixels: &mut [u32], scratch: &mut [i32],
           profile: &mut [u8], frame: &mut [u32]) -> bool {
  var h = match jpeg.inspect(data) { .Some(v) => v, .None => { return false }, }
  var words = match jpeg_decode.scratchWords(data) { .Some(v) => v, .None => { return false }, }
  if (pixels.len != h.width * h.height || scratch.len < words) return false
  return icc.decodeJpegSrgb(data, pixels, scratch, profile, frame)
}
```

- `scratch` holds the signed 32-bit words required by `jpeg_decode.scratchWords(data)`.
- `profile` holds the combined APP2 ICC payload in bytes. Use up to `codec.MAX_PROFILE_BYTES` (16 MiB) for arbitrary JPEGs or an empty slice for a file known to have no embedded profile. Malformed segment sequences and short buffers fail decoding.
- `frame` is temporary pixel storage. It can be empty for orientation 1. All other orientations require at least `pixels.len` words. Color conversion runs before the EXIF transform. With orientations 5 through 8, the display width is `h.height` and the display height is `h.width`. All other orientations preserve the encoded dimensions.

## Reuse a transform

Use `icc.fromProfile(data)` for the rendering intent in the ICC header, `icc.fromProfileWith(data, intent)` to choose an intent, or `icc.fromPng(info.gamma, info.chromaticities)` for a PNG without an iCCP or sRGB chunk. These return `Option<Transform>`. A profile transform borrows its profile bytes, so keep them alive and unchanged. `icc.apply(&transform, pixels)` converts premultiplied words in place, preserving alpha. It unpremultiplies translucent samples before transforming them. `icc.isIdentity(&transform)` checks the single-channel and gray ramps at 8-bit precision. A multidimensional LUT can change mixed colors even when these ramps match. As in the original Silk's `decodeSrgb`, the display-ready entry points skip any transform that passes this check, so an sRGB profile leaves samples, including translucent ones, unchanged.

`icc.deviceColor(data, intent, components)` returns `Option<RGB>` with unquantized `r`, `g` and `b` values between 0 and 1. Inputs are normalized device components in profile order. Their count must match the profile. `icc.headerIntent(data)` reads the intent, defaulting to perceptual when it is missing or out of range.

## Profile coverage

- RGB matrix and gray tone reproduction curves support identity, gamma, sampled tables and parametric types 0 through 4. Pixel transforms tabulate these curves once per channel.
- AToB tables support lut8Type, lut16Type and lutAToBType with XYZ or Lab connection space. The intent's table takes priority, followed by A2B0 and then a matrix or gray model. Absolute colorimetric uses A2B1 without media-white scaling.
- Device-color LUTs accept one to eight input channels and three connection-space outputs. Pixel transforms are limited to one or three input channels and the formats supported by the raw decoders. Profile and CLUT sizes are bounded to 16 MiB. No output-profile conversion, proofing or black-point compensation is provided.
- As in the original Silk, the profile header's declared size only has to fit the buffer, and tags are bounded by the bytes present.
- Unsupported or malformed ICC contents return `.None` from the transform builders and leave decoded samples unchanged. This fallback applies only after successful extraction of the profile from its container.

Run `silk task check codec both` and `silk task optimized codec both`. [The color tests](icc_tests.silk) cover matrix and gray profiles, all three LUT formats, alpha preservation, rendering intents, PNG color precedence, EXIF rotation, short buffers and invalid data.

## Comparison with the original Silk

Profile coverage matches the original Silk's [icc.silk](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/codec/src/icc.silk) at the pinned revision. Neither implementation offers output profiles, proofing or black-point compensation.

[The comparison script](compare.py) also times `decodeSrgb` (`image_codec.decodeOwnedSrgb` in Silk) on a 512 by 384 image with two embedded profiles: a matrix and gamma 1.8 profile, and an 8-bit 9-point CLUT (`mft1`) profile with a Lab connection space. The original Silk and both Silk backends produced identical bytes for all four files. Median milliseconds per decode, including decoding, conversion and, for JPEG, orientation, on the host and settings described in the [JPEG notes](JPEG.md#comparison-with-silk):

| Input | Original Silk LLVM | Silk LLVM -O3 | Silk direct -O3 |
|---|---:|---:|---:|
| JPEG, matrix profile | 19.719 | 11.983 | 13.543 |
| PNG, matrix profile | 20.717 | 15.927 | 16.764 |
| JPEG, CLUT profile | 59.371 | 37.030 | 37.693 |
| PNG, CLUT profile | 62.024 | 38.934 | 40.392 |

# PNG codec

Add `png_codec = { path = "../silk-modules/png_codec" }` to the consumer's `[dependencies]`. The only local dependency is [rgba_image](../rgba_image/). The package uses the standard library for CRC, zlib and DEFLATE.

## Owned bytes

- `decodeOwned(allocator, data)` returns an owned premultiplied RGBA8 image. `decodeOwnedWithMetadata(allocator, data)` additionally retains gamma, chromaticities, sRGB intent and ICC bytes. Access the retained ICC data with `decoded.metadata.profile()`. Neither API applies color conversion.
- `encode(allocator, &image)` compresses the pixels to a PNG in a `Vec<u8>`. `encodeRgba(allocator, width, height, source)` accepts the same tightly packed premultiplied byte format. Both emit straight-alpha RGBA, filter type None and sRGB perceptual intent. The input is unchanged.
- The encoder writes compressed bytes directly into the IDAT payload. It reserves the stored-block upper bound, then truncates the vector to the file length. A compressed ICC profile can require a 16 MiB scratch allocation when decoding.

## Reusable buffers

The allocation-free entry points `inspect`, `decode`, `decodeWithMetadata`, `decodeProfile`, `encodedSize` and `encodePixels` retain the [original codec contracts](../codec/). Packed pixels are numeric `0xRRGGBBAA` words. The stored-block encoder has a deterministic output size.

The [tests](../codec/vectors.silk) compare independent original Silk PNG fixtures to both pixel representations and round-trip the owned result. Run `silk task check codec both` and `silk task optimized codec both` from the workspace root.

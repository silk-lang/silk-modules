# Display-ready images

Add `image_codec = { path = "../silk-modules/image_codec" }` to the consumer's `[dependencies]`. This facade combines [PNG](../png_codec/), [JPEG](../jpeg/) and [RGBA storage](../rgba_image/) with the workspace's [ICC transforms](../codec/COLOR.md).

```silk
import image_codec
import std.mem.allocator { AllocRef }

fn show(a: AllocRef, file: &[u8]) -> Result<image_codec.Image, image_codec.DecodeError> {
  return image_codec.decodeOwnedSrgb(a, file)
}
```

The result is tightly packed premultiplied RGBA8 in display order. PNG uses embedded ICC data first, then sRGB intent, then gamma and chromaticities. JPEG uses its embedded ICC profile and applies EXIF orientation after color conversion. Conversion works in place. Only a nontrivial orientation needs a second image. Unsupported profiles leave samples unchanged. Unknown signatures return `DecodeError.Unsupported`.

`pngTransform` and `jpegTransform` borrow the metadata's ICC bytes. Keep the metadata alive through the last use of the transform. `applyImage` accepts owned RGBA storage. For caller-managed packed pixels, use `apply`, `decodeSrgb` for PNG or `decodeJpegSrgb` for JPEG. The workspace retains the original `codec.icc` entry points.

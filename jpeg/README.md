# JPEG

Add `jpeg = { path = "../silk-modules/jpeg" }` to the consumer's `[dependencies]`. Its only local dependency is [rgba_image](../rgba_image/). The caller-buffer functions use no heap storage. It accepts sequential and progressive grayscale and RGB images.

```silk
import jpeg

fn decodeInto(data: &[u8], pixels: &mut [u32], scratch: &mut [i32]) -> bool {
  var h = match jpeg.inspect(data) { .Some(v) => v, .None => { return false }, }
  var words = match jpeg.scratchWords(data) { .Some(n) => n, .None => { return false }, }
  if (pixels.len != h.width * h.height || scratch.len < words) return false
  return jpeg.decode(data, pixels, scratch)
}
```

Supply disjoint slices. The decoder writes opaque RGBA in encoded row order. See [JPEG decoding](../codec/JPEG.md) for limits, ICC profiles, orientation, tests and benchmarks. Existing users can continue to use `codec.jpeg` and `codec.jpeg_decode`.

For owned output, use `decodeOwned(allocator, data)` or `decodeWithMetadata(allocator, data)`. The latter returns unrotated RGBA bytes in `image`, the EXIF value in `metadata.orientation` and the ordered APP2 bytes via `metadata.profile()`. Use `read(allocator, data)` for metadata alone or `inspectChecked(data)` for a header with a typed error. The decoder writes bytes directly into the final image.

The package facade is `lib.silk`. The checkout's direct-file builds use `mod.silk`. The three files under `jpeg/` forward imports inside the package so both build modes share the same decoder.

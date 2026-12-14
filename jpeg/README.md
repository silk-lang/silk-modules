# JPEG

Add `jpeg = { path = "../vel-modules/jpeg" }` to the consumer's `[dependencies]`. This package uses only the standard library and allocates no heap storage. It accepts sequential and progressive grayscale and RGB images.

```vel
import jpeg

fn decodeInto(data: &[u8], pixels: &mut [u32], scratch: &mut [i32]) -> bool {
  h := match jpeg.inspect(data) { .Some(v) => v, .None => { return false; }, };
  words := match jpeg.scratchWords(data) { .Some(n) => n, .None => { return false; }, };
  if (pixels.len != h.width * h.height || scratch.len < words) return false;
  return jpeg.decode(data, pixels, scratch);
}
```

Supply disjoint slices. The decoder writes opaque RGBA in encoded row order. See [JPEG decoding](../codec/JPEG.md) for limits, ICC profiles, orientation, tests and benchmarks. Existing users can continue to use `codec.jpeg` and `codec.jpeg_decode`.

The package facade is `lib.vel`. The checkout's direct-file builds use `mod.vel`. The three files under `jpeg/` forward imports inside the package so both build modes share the same decoder.

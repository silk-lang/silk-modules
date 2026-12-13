# CPU graphics

This Vel port draws from [Silk graphics](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules), principally `geometry`, `vector`, `codec` and `atlas`. It also adapts the affine and angle algorithms from Silk's standard library under the [Silk license](LICENSE-silk). The [SVG renderer](../svg) and [Gfx math](../gfx) use the same primitives.

## Draw and encode

```vel
import graphics as g { Region }

fn main() -> i32 {
  pixels: [256]u32 = {};
  scratch: [16]u32 = {};
  box: Region = { 3, 3, 13, 13 };
  if (!g.flood(16, pixels, box, 0x2878ffffU, 255)) return 1;
  if (!g.gaussianBlur(16, pixels, scratch, 1.0, 1.0)) return 2;
  png: [1121]u8 = {};
  if (!g.encodePixels(16, 16, pixels, png)) return 3;
  return 0;
}
```

All pixel APIs share row-major premultiplied `0xRRGGBBAA` words. The numeric value is independent of host byte order. The `flood` color and the input to `premultiply` use straight alpha. Images must have positive dimensions and at most 2²⁶ pixels.

- [Geometry](geometry.vel) uses `f64`, closed rectangles and column vectors. `multiply(a,b)` applies `b` first. Rotation takes degrees. `inverse` normalizes each row before computing the determinant. `viewport` supports meet, slice and stretch with fractional anchors. An empty intersection returns `.None` while a shared edge keeps its position.
- [Bounds](bounds.vel) finds quadratic and cubic Bézier extrema after transforming the controls. Ellipse bounds use the two transformed radii. These functions accept singular transforms and return `.None` for invalid or unrepresentable bounds.
- [Math](math.vel) supplies paired sine/cosine, atan2, square root and scaled length for geometry. Trigonometric functions take radians. Reduce large degree values with `radians` before calling them. These approximations target graphics precision, including a binary64 period reduction for very large radian arguments.
- [Compositing](color.vel) includes exact nearest-byte opacity, source-over and the Porter-Duff source operators. [Filters](filter.vel) cover rectangular flood, translation, custom 4×5 color matrices, saturation, hue rotation, luminance-to-alpha, erosion, dilation and Gaussian blur. Filters infer height from length and width. A flood clears pixels outside its half-open rectangle. Morphology and blur work in place with a separate scratch slice of at least `max(width,height)` words. Pixels beyond image boundaries are transparent. Blur uses a quantized Gaussian below σ=2 and three sliding box passes above it. Supported σ ranges from 0 to 1,000,000.
- [PNG encoding](png.vel) writes straight-alpha RGBA8 with perceptual sRGB intent. `encodedSize(w,h)` gives the exact output length or zero on invalid dimensions. `encodePixels` validates both slices before writing. It emits uncompressed DEFLATE blocks directly into the destination to avoid a temporary copy. Use [codec](../codec) for PNG decoding. GPU rendering, retained UI scenes, the graphics editor, and full path stroking remain outside this subset.

## Blending and image effects

[Blending](blend.vel) implements all 16 CSS blend modes on premultiplied bytes, including hue, saturation, color and luminosity. Pass `true` for source-over compositing or `false` to preserve the input alpha. `arithmetic` applies four coefficients to normalized channels and clamps color to the new alpha.

[Filters](filter.vel) also include the following operations from `graphics/modules/vector/src/filter.silk`.

- `ComponentTransfer.identity()` provides four byte lookup tables for straight RGBA. Assign `Transfer.linear`, `Transfer.gamma` or `Transfer.table(values, discrete)` to individual channels. Apply with `pixel` to premultiplied data.
- `convert(pixels, linear)` converts in place between sRGB and linear light. It memoizes channel and alpha pairs in 128 KiB of stack storage. Conversion to 8-bit linear values can lose dark shades.
- `tile` repeats a half-open source rectangle, `displacementMap` uses separate X and Y scales and map channels, and `convolveMatrix` supports rectangular kernels, explicit targets, divisor, bias, alpha preservation and duplicate, wrap or transparent edges. Use distinct, equal-sized input and output buffers. For convolution the region also bounds the source samples and output beyond it clears to transparent black.

[Noise and lighting](effects.vel) use the same half-open regions. Pass a device-to-user transform and seed to `turbulence`. `TurbulenceSettings` specifies frequency per axis, up to 32 octaves, fractal noise or turbulence and an optional stitching rectangle. The four channels share one lattice and use separate gradients. `lighting` accepts a distinct source and destination and derives surface normals from the source alpha with one-sided differences at edges. Set the light coordinates in pixels and angles in degrees. A negative limiting cone angle disables the spot cone. Specify the lighting color as straight RGBA. Specular output takes alpha from the brightest channel.

## Texture packing

[Atlas](atlas.vel) manages texture coordinates and eviction. The renderer owns the texture pixels. Use `Atlas.new(alloc, AtlasOptions.defaults())`, call `beginFrame` before each frame, then `allocate` or `touch` each tile you draw. Keep the allocator alive for the lifetime of the atlas.

The three texture kinds have independent budgets. Allocation returns the texture index and half-open bounds with padding excluded. Ordered links between occupied slots represent shelf gaps implicitly. A freed or evicted tile loses its generation, so `get`, `free` and `touch` reject stale handles. When full, allocation retries after evicting the oldest eligible tile. Inspect `evicted()` even after a failed allocation and call `clearEvicted()` when consumed. Epoch pinning also protects tiles from frames newer than `setGpuFinishedFrame`. The current frame is always protected from automatic eviction.

## Checks and workloads

[Tests](tests.vel) cover transformed curve extrema, every byte/opacity pair, alpha conversion, PNG checksums across a DEFLATE boundary, filter behavior, shelf density and disjointness, stale handles, padding, pinning and LRU eviction. [Benchmarks](bench.vel) report median time over nine runs after one warmup, with exact checksums for both workloads.

```sh
vel task check graphics both
vel task bench graphics both
```

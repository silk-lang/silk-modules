# CPU graphics

This Silk port draws from [the original Silk graphics](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules), principally `geometry`, `vector`, `codec` and `atlas`. It also adapts the affine and angle algorithms from the original Silk's standard library under the [the original Silk license](LICENSE-silk). The [SVG renderer](../svg) and [Gfx math](../gfx) use the same primitives.

## Paths and transforms

[Geometry](geometry.silk) uses SVG column vectors. `multiply(left, right)` applies the right transform first. `rotation` takes radians and `rotate` takes degrees. `Vector` is an alias for `Point`. Use `mapVector` to omit translation. The [4×4 module](transforms.silk) retains perspective until `flattened` reports whether an affine transform suffices.

Use [Path](path.silk) to retain absolute segments, or pass the segment slice from [the SVG parser](svg_geometry.silk) directly to [bounds](bounds.silk) and [markers](markers.silk). Start an owned path with a move. `append` returns `.Ok(false)` for an invalid sequence or a nonfinite coordinate. An allocation error also leaves the previous endpoint and subpath intact. Close resolves to the subpath start. Clearing the path keeps its capacity. Signed radii and rotation in degrees survive storage until [arc resolution](arcs.silk).

The six geometry test files cover all 67 named tests from the pinned original Silk package, including malformed input, extreme scales, transformed curve extrema, and marker placement.

## Projective paths and lengths

[VectorPath](vector_path.silk) stores separate verb and coordinate arrays. Use this representation for center-defined elliptical arcs with oblique axes or a sweep of more than one turn. [Projective fills](projective.silk) append coverage lines after clipping in homogeneous coordinates. `Homography.fromMatrix` restricts a CSS transform to the source plane. The sign of its homogeneous component affects visibility.

[Path metrics](path_metric.silk) measures centerline length before clipping, including explicit closing edges. Use `measureLength` for an SVG segment slice and `measureVectorLength` for a vector path. The corresponding `InSpace` functions accept a homography. Supply an absolute tolerance. Successful results report an estimate and an error bound. Check for `InvalidInput`, `NumericLimit` and `AccuracyLimit` instead of treating a failed measurement as zero.

The [length benchmark](path_metric_bench.silk) verifies each batch against a known length. The [projective](projective_tests.silk) and [length](path_metric_tests.silk) suites cover 24 and 9 upstream tests respectively.

## Draw and encode

```silk
import graphics as g { Region }

fn main() -> i32 {
  var pixels: [256]u32 = {}
  var scratch: [16]u32 = {}
  var box: Region = { 3, 3, 13, 13 }
  if (!g.flood(16, pixels, box, 0x2878ffffU, 255)) return 1
  if (!g.gaussianBlur(16, pixels, scratch, 1.0, 1.0)) return 2
  var png: [1121]u8 = {}
  if (!g.encodePixels(16, 16, pixels, png)) return 3
  return 0
}
```

All pixel APIs share row-major premultiplied `0xRRGGBBAA` words. The numeric value is independent of host byte order. The `flood` color and the input to `premultiply` use straight alpha. Images must have positive dimensions and at most 2²⁶ pixels.

- [Geometry](geometry.silk) uses `f64`, closed rectangles and column vectors. `multiply(a,b)` applies `b` first. `rotate` takes degrees. `inverse` normalizes each row before computing the determinant. `viewport` supports meet, slice and stretch with fractional anchors. An empty intersection returns `.None` while a shared edge keeps its position.
- [Bounds](bounds.silk) finds quadratic and cubic Bézier extrema after transforming the controls. Ellipse bounds use the two transformed radii. These functions accept singular transforms and return `.None` for invalid or unrepresentable bounds.
- [Math](math.silk) supplies paired sine/cosine, atan2, square root and scaled length for geometry. Trigonometric functions take radians. Reduce large degree values with `radians` before calling them. These approximations target graphics precision, including a binary64 period reduction for very large radian arguments.
- [Compositing](color.silk) includes exact nearest-byte opacity, source-over and the Porter-Duff source operators. [Filters](filter.silk) cover rectangular flood, translation, custom 4×5 color matrices, saturation, hue rotation, luminance-to-alpha, erosion, dilation and Gaussian blur. Filters infer height from length and width. A flood clears pixels outside its half-open rectangle. Morphology and blur work in place with a separate scratch slice of at least `max(width,height)` words. Pixels beyond image boundaries are transparent. Blur uses a quantized Gaussian below σ=2 and three sliding box passes above it. Supported σ ranges from 0 to 1,000,000.
- [PNG encoding](png.silk) writes straight-alpha RGBA8 with perceptual sRGB intent. `encodedSize(w,h)` gives the exact output length or zero on invalid dimensions. `encodePixels` validates both slices before writing. It emits uncompressed DEFLATE blocks directly into the destination to avoid a temporary copy. Use [codec](../codec) for PNG decoding. Full path stroking remains outside this subset.

## Blending and image effects

[Blending](blend.silk) implements all 16 CSS blend modes on premultiplied bytes, including hue, saturation, color and luminosity. Pass `true` for source-over compositing or `false` to preserve the input alpha. `arithmetic` applies four coefficients to normalized channels and clamps color to the new alpha.

[Filters](filter.silk) also include the following operations from `graphics/modules/vector/src/filter.silk`.

- `ComponentTransfer.identity()` provides four byte lookup tables for straight RGBA. Assign `Transfer.linear`, `Transfer.gamma` or `Transfer.table(values, discrete)` to individual channels. Apply with `pixel` to premultiplied data.
- `convert(pixels, linear)` converts in place between sRGB and linear light. It memoizes channel and alpha pairs in 128 KiB of stack storage. Conversion to 8-bit linear values can lose dark shades.
- `tile` repeats a half-open source rectangle, `displacementMap` uses separate X and Y scales and map channels, and `convolveMatrix` supports rectangular kernels, explicit targets, divisor, bias, alpha preservation and duplicate, wrap or transparent edges. Use distinct, equal-sized input and output buffers. For convolution the region also bounds the source samples and output beyond it clears to transparent black.

[Noise and lighting](effects.silk) use the same half-open regions. Pass a device-to-user transform and seed to `turbulence`. `TurbulenceSettings` specifies frequency per axis, up to 32 octaves, fractal noise or turbulence and an optional stitching rectangle. The four channels share one lattice and use separate gradients. `lighting` accepts a distinct source and destination and derives surface normals from the source alpha with one-sided differences at edges. Set the light coordinates in pixels and angles in degrees. A negative limiting cone angle disables the spot cone. Specify the lighting color as straight RGBA. Specular output takes alpha from the brightest channel.

## Texture packing

[Atlas](atlas.silk) manages texture coordinates and eviction. The renderer owns the texture pixels. Use `Atlas.new(alloc, AtlasOptions.defaults())`, call `beginFrame` before each frame, then `allocate` or `touch` each tile you draw. Keep the allocator alive for the lifetime of the atlas.

The three texture kinds have independent budgets. Allocation returns the texture index and half-open bounds with padding excluded. Ordered links between occupied slots represent shelf gaps implicitly. Each slot stores one extra index. At shelf endpoints this index points to the other end, so the allocator can skip incompatible rows in constant time. A freed or evicted tile loses its generation, so `get`, `free` and `touch` reject stale handles. When full, allocation retries after evicting the oldest eligible tile. Inspect `evicted()` even after a failed allocation and call `clearEvicted()` when consumed. Epoch pinning also protects tiles from frames newer than `setGpuFinishedFrame`. The current frame is always protected from automatic eviction.

For rectangular textures, use `ShelfAllocator.new(alloc, width, height)` with generational `TileId` handles. `canEvict` checks the GPU fence. An explicit `evictUnusedSince` sweep applies the supplied cutoff even if it is later than the current frame.

## Retained scenes and editor

[Scene](ui_scene.silk) stores device-space primitives with straight-alpha colors. Create a scene with `Scene.make(alloc)`, submit primitives, then call `finish()` to prepare the root layer (index zero) and children. Read each layer's `batches` in order. Within a batch, pass its kind and indices from `start` up to but excluding `end` to `primitive`. The [bounds tree](scene_bounds.silk) assigns increasing orders where primitives share pixels. Stable sorting groups by texture within an order. Use `pushLayer` only when grouping by kind and texture preserves the desired order. Isolated layers apply opacity to their combined contents. Replay uses operation indices, including pushes and pops. Call `clear` between frames to reuse storage.

[Document](editor.silk) retains rectangles, ellipses and shared atlas images with stable IDs. Use `Node.rect` and set `kind` to 1 for an ellipse or the value returned by `addTile` for an image. Flag bits 1, 2 and 4 hide a node, disable hits and enable gradients respectively. Use `hit` in world coordinates. `paint` clears and finishes a scene using the camera zoom and device scale. The optional culling pass skips blocks of 64 elements, recomputing bounds only for dirty blocks. A tile view changes the painted rectangle and an image source changes its texture coordinates. Both preserve hit geometry. Atlas allocations stay with the caller.

[drawScene](scene_cpu.silk) composites a finished scene over supplied premultiplied pixels. Supply a slice of `SceneTexture` values keyed by the tile's texture number. Glyphs use the low alpha byte. Missing textures draw nothing. Rectangles, rounded clips, borders, shadows, sRGB gradients, underlines, A8 paths, sprites, scroll groups and affine, filtered and masked layers are supported. Scrolling can be updated after finishing. Nested layers use full-size temporary buffers and are limited to 63 levels. Affine sampling uses bilinear filtering on the original framebuffer. Fractional coverage, wave, dash and shadow rasterization can differ from the original Silk.

After finishing a scene, [surfacePlacements](scene_placement.silk) reports visible surface clips, corner radii and occlusion by later primitives. Only unobstructed surfaces in the root layer with compatible clips can be promoted. For CPU animation, assign nonzero IDs with `pushTaggedEffectLayer` or `pushTaggedTransformLayer` and pass the current overrides to `drawSceneWithOverrides`. The [GPU renderer](ui_renderer/) has its own submission path. CPU override checks cover affine transforms and leave projective and GPU override behavior unverified.

[Scene tests](scene_tests.silk) adapt the upstream linear overlap oracle, grid height bound, card batches, texture stability, replay, layer and pixel checks, plus all four editor fixtures including the 10,000-node viewport and 130 overlapping images.

## Checks and workloads

[Tests](tests.silk) cover transformed curve extrema, every byte/opacity pair, alpha conversion, PNG checksums across a DEFLATE boundary, filter behavior, shelf density and disjointness, stale handles, padding, pinning and LRU eviction. [Benchmarks](bench.silk) report median time over nine runs after one warmup, with exact checksums for both workloads.

```sh
silk task check graphics both
silk task bench graphics both
```

The [native UI renderer](ui_renderer) is a separate WebGPU package with a headless readback suite and dense-frame benchmark.

## Vector painting and strokes

[Paint](paint.silk) supports solid color, gradients with a reusable color
ramp, and nearest or bilinear image sampling. Use `fill` for sRGB and
`fillLinearRgb` for linear-light compositing. [Projective paint](projective_paint.silk)
maps samples through the inverse homography.

[Stroker](stroke_projective.silk) constructs outlines in source space,
including dashes, caps, round and clipped miter joins, and [arc joins](stroke_arcs.silk).
Reuse a stroker across paths. `reserve` preallocates workspace for vertices
and dashes. Use `stroke` and `bounds` with an affine transform or
`strokeProjective` and `boundsProjective` with a homography.
These APIs are separate from the existing vector rasterizer.

Use `strokeInSpace` or `boundsInSpace` when projection into another
coordinate system affects stroke width or dash placement. The
[curve helpers](stroke_space_curve.silk) split rational curves and handle
horizon crossings. [Layers](paint_layer.silk) support bounded, clipped
and masked composition with sRGB and linear-light variants.

[Flattening](flatten.silk) converts vector paths to lines with a bounded
tolerance. [Strip rasterization](strips.silk) handles nonzero and even-odd
coverage and sparse surfaces. [Pixmap](pixmap.silk) implements packed RGBA
operations. For repeated [filter](filter.silk) operations, reuse a `BlurPlan`
or a displacement table and pass the affected region to the bounded variants.
The [check map](../porting/checks.csv) includes all 177 named tests in
the pinned original Silk vector sources. Hardware and performance coverage remains
workload-specific.

## Retained scene paths and gradients

`PathCache.make(alloc)` records rasterized coverage by geometry id,
linear transform, quarter-pixel translation and fill rule or stroke.
Call `beginFrame` once per frame. Change the id whenever the path changes.
An id of zero requests an uncached draw clipped to the current mask.
`rasterizeWork` and `insertPreRasterized` support preparing paths outside
the draw loop. Entries store a dense 8-bit coverage mask. Memory costs can
differ from the original Silk's sparse strips. See the [cache tests](path_cache_tests.silk).

The [gradient adapter](scene_gradients.silk) interpolates CSS colors before
submitting ordinary stops to the scene. The [override API](scene_properties.silk)
supports affine layer transforms, masks, scroll positions and effects.
[CPU checks](scene_cpu_tests.silk) exercise their interaction with sprites,
paths, shadows, borders, filters and gradient fills.

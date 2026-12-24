# Vector rasterization and paint

The graphics package follows the original Silk's `lib/graphics/modules/vector` at modules
`f87d615`: flattening in [flatten.silk](flatten.silk), the sparse strip
rasterizer in [strips.silk](strips.silk), shaders and fills in
[paint.silk](paint.silk), [paint_shader.silk](paint_shader.silk) and
[paint_image.silk](paint_image.silk), layers, masks and blend modes in
[paint_layer.silk](paint_layer.silk), and projective paint in
[projective.silk](projective.silk) and [projective_paint.silk](projective_paint.silk).
Coverage and flattening tolerance are the same as the original Silk's, so callers such as
SVG can rely on the same bytes.

## How it matches the original Silk

- Flattening uses Wang's formula with the same segment counts, samples
  quadratics and cubics by de Casteljau steps of `k / n`, rotates arc bases
  once and clips in double precision before narrowing to f32 lines. The
  default tolerance is 0.25 device pixels, split between interpolation and
  f32 rounding.
- The rasterizer accumulates exact signed area into four-row bands aligned to
  y = 0, stored column major so that one column is one word. It rounds
  coverage to bytes as `round(min(|winding|, 1) * 255)` with the nonzero or
  even-odd fold, and emits runs of partial columns as strips and runs of full
  columns as fills. Lines outside the canvas are split at the side walls and
  clamped, which keeps the winding seen by visible pixels. Aliased fills
  sample pixel centers.
- `graphics.math.sqrt` is the correctly rounded hardware root, as the original Silk's
  `f64.sqrt`. The previous Newton iteration differed in the last bit for
  some inputs.
- Paint composites premultiplied `0xRRGGBBAA` words with the same
  round-to-nearest division as the original Silk. `Pixmap.fillShader` and
  `fillShaderLinearRgb` paint byte storage through the same kernels.

For example, a 0.75 px band from y = 0.375 covers row 0 with 159 and row 1
with 32, as in the original Silk. `subpixelBand` in [vector_tests.silk](vector_tests.silk)
checks this.

## Checks

```sh
silk task check graphics both
silk task optimized graphics both
silk task graphics vector both
```

`silk task graphics vector` runs two benchmarks against the six the original Silk image
digests in [vector/bench/silk.sha256](vector/bench/silk.sha256). The
[vector package bench](vector/bench) uses the separate fused `vector`
package. The [API bench](vector/api_bench) draws the same scenes through
`graphics.VectorPath`, `graphics.Stroker`, `graphics.Rasterizer` and
`graphics.fill`, the calls the upstream bench makes. All six images equal
the original Silk's checksums on both Silk backends.

## Performance

Median milliseconds per frame over 20 frames, median of five interleaved
launches (`compare.py --api --runs 5`), all pinned to one logical CPU of an
Intel Xeon at 2.30 GHz shared with other work, on December 17 2026 (load
average about 0.1 to 0.5). The original Silk is compiler 0.1.0-dev.119 with
`--optimization speed --backend llvm`. Silk is release 716-c6d82654c2d9 at
`-O3`, from main 13190c2.

| Scene | Original Silk LLVM | Silk LLVM, graphics API | Ratio | Silk direct, graphics API | Ratio |
|---|---:|---:|---:|---:|---:|
| fills | 4.223 | 4.397 | 1.04 | 6.59 | 1.56 |
| strokes | 5.737 | 6.265 | 1.09 | 8.58 | 1.50 |
| gradients | 2.785 | 2.261 | 0.81 | 2.43 | 0.87 |
| polygon | 3.613 | 3.653 | 1.01 | 5.06 | 1.40 |
| icons | 10.466 | 11.088 | 1.06 | 14.34 | 1.37 |
| images | 4.788 | 4.079 | 0.85 | 4.65 | 0.97 |

The original Silk's direct backend takes 14 to 89 ms on the same scenes, so Silk direct is
3 to 16 times faster than it. The host ran about 20 percent slower than in
the previous measurement for both compilers; the ratios are what to compare.

Splitting the icons scene (4,000 small circles and stars) showed most of the
remaining gap is flattening: 1.17 ms in Silk against 0.91 ms in the original Silk per
frame, while rasterizing and painting are within 6 percent. Switching to the
hardware square root cut Silk's flattening from 1.59 ms and its stroke scene
from 6.2 ms.

### Glyph-sized fills

The [glyph bench](vector/glyph_bench) fills thousands of 4 to 40 px
outlines, the shape of font rendering, with an original Silk twin through
`graphics-vector`. The host alternates between a fast and a 25 percent
slower state per process, so these are the fastest frames from five
interleaved launches pinned to one CPU, on December 17 2026 with release
716-c6d82654c2d9 (main 13190c2). The original Silk direct is from the earlier run with
release 690.

| Scene | Original Silk LLVM | Silk LLVM | Ratio | Silk direct | Ratio | Original Silk direct |
|---|---:|---:|---:|---:|---:|---:|
| glyphs (2000, coverage) | 6.84 | 6.43 | 0.94 | 7.20 | 1.05 | 21.06 |
| small (4000, coverage) | 6.24 | 6.57 | 1.05 | 8.08 | 1.29 | 21.22 |
| painted (glyphs + solid) | 8.33 | 9.02 | 1.08 | 10.73 | 1.29 | 52.23 |

Median frames were 7.30, 7.93 and 9.16 ms (glyphs), 8.02, 8.35 and 10.24 ms
(small) and 10.2, 11.01 and 13.94 ms (painted) for the original Silk LLVM, Silk LLVM and
Silk direct.

Silk LLVM is level with the original Silk LLVM on glyphs and 5 to 8 percent behind on small
and painted; Silk direct is 2.6 to 4.9 times faster than the original Silk direct. On the direct backend about half the time is
`accumulate` and `resolve` in [strips.silk](strips.silk), spread evenly rather
than in one loop. Variants that kept the coverage bytes identical measured
as follows; none was kept.

- Raw pointers in `accumulate` (no bounds checks, incremental band
  addressing): no change on either backend. The checks were not the cost.
- Four scalar sums instead of a `[4]f32` in `resolve`: no change. With a
  four-argument `alphaWord` the direct backend stopped inlining it and got
  slower until the bytes were computed in `resolve` itself.
- Truncating through the float bits (add 2^23, read the low significand
  bits, subtract one where that rounded up) instead of `@cast<i32>`:
  direct 4 percent faster, LLVM 5 to 12 percent slower.

The direct backend's `@cast<i32>` of an `f32` is the remaining gap: it widens
to f64, tests NaN and both bounds with branches and then converts, about
fourteen instructions where LLVM uses one `cvttss2si`. `accumulate` does two
per row and two per line, `resolve` four per touched column. There is no
`Build.backend` query to pick the bit trick for the direct backend only, so
the fix belongs in the compiler: a `cvttss2si` fast path that falls back to
the saturating sequence only on the 0x80000000 sentinel.

To repeat the comparison, build the upstream bench in
`modules/lib/graphics/modules/vector/bench` with
`$ORIGINAL_SILK build --optimization speed --backend llvm` and run

```sh
taskset -c 3 python3 graphics/vector/bench/compare.py --api --backend llvm \
  --original ../modules/build/x86_64-unknown-linux-gnu/release/graphics-vector-bench \
  --runs 5 --allow-differ strokes
```

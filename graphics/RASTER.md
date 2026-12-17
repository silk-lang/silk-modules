# Vector rasterization and paint

The graphics package follows Silk's `lib/graphics/modules/vector` at modules
`f87d615`: flattening in [flatten.vel](flatten.vel), the sparse strip
rasterizer in [strips.vel](strips.vel), shaders and fills in
[paint.vel](paint.vel), [paint_shader.vel](paint_shader.vel) and
[paint_image.vel](paint_image.vel), layers, masks and blend modes in
[paint_layer.vel](paint_layer.vel), and projective paint in
[projective.vel](projective.vel) and [projective_paint.vel](projective_paint.vel).
Coverage and flattening tolerance are the same as Silk's, so callers such as
SVG can rely on the same bytes.

## How it matches Silk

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
- `graphics.math.sqrt` is the correctly rounded hardware root, as Silk's
  `f64.sqrt`. The previous Newton iteration differed in the last bit for
  some inputs.
- Paint composites premultiplied `0xRRGGBBAA` words with the same
  round-to-nearest division as Silk. `Pixmap.fillShader` and
  `fillShaderLinearRgb` paint byte storage through the same kernels.

For example, a 0.75 px band from y = 0.375 covers row 0 with 159 and row 1
with 32, as in Silk. `subpixelBand` in [vector_tests.vel](vector_tests.vel)
checks this.

## Checks

```sh
vel task check graphics both
vel task optimized graphics both
vel task graphics vector both
```

`vel task graphics vector` runs two benchmarks against the six Silk image
digests in [vector/bench/silk.sha256](vector/bench/silk.sha256). The
[vector package bench](vector/bench) uses the separate fused `vector`
package. The [API bench](vector/api_bench) draws the same scenes through
`graphics.VectorPath`, `graphics.Stroker`, `graphics.Rasterizer` and
`graphics.fill`, the calls the upstream bench makes. Five of its six images
equal Silk's bytes. The stroke scene differs because the stroker is not yet
byte exact; the script reports that scene instead of failing.

## Performance

Median milliseconds per frame over 20 frames, median of five interleaved
launches, all pinned to one logical CPU of an Intel Xeon at 2.30 GHz shared
with other work. Silk is compiler 0.1.0-dev.119 with
`--optimization speed --backend llvm`. Vel is release 687 at `-O3`.

| Scene | Silk LLVM | Vel LLVM, graphics API | Ratio | Vel direct, graphics API |
|---|---:|---:|---:|---:|
| fills | 3.575 | 3.657 | 1.02 | 6.361 |
| strokes | 4.869 | 4.642 | 0.95 | 9.009 |
| gradients | 2.341 | 1.928 | 0.82 | 2.772 |
| polygon | 3.081 | 3.250 | 1.06 | 4.653 |
| icons | 8.885 | 9.492 | 1.07 | 15.043 |
| images | 4.053 | 3.464 | 0.85 | 5.399 |

Silk's direct backend takes 14 to 89 ms on the same scenes, so Vel direct is
3 to 16 times faster than it.

Splitting the icons scene (4,000 small circles and stars) showed most of the
remaining gap is flattening: 1.17 ms in Vel against 0.91 ms in Silk per
frame, while rasterizing and painting are within 6 percent. Switching to the
hardware square root cut Vel's flattening from 1.59 ms and its stroke scene
from 6.2 ms.

### Glyph-sized fills

The [glyph bench](vector/glyph_bench) fills thousands of 4 to 40 px
outlines, the shape of font rendering, with a Silk twin through
`graphics-vector`. The host alternates between a fast and a 25 percent
slower state per process, so these are the fastest frames over at least
200 frames from interleaved launches pinned to one CPU, release 690.

| Scene | Silk LLVM | Vel LLVM | Vel direct | Silk direct |
|---|---:|---:|---:|---:|
| glyphs (2000, coverage) | 5.67 | 5.97 | 8.59 | 21.06 |
| small (4000, coverage) | 6.22 | 6.45 | 9.67 | 21.22 |
| painted (glyphs + solid) | 7.89 | 8.40 | 13.47 | 52.23 |

Vel LLVM is within 4 to 6 percent of Silk LLVM and Vel direct is 2.2 to 3.9
times faster than Silk direct. On the direct backend about half the time is
`accumulate` and `resolve` in [strips.vel](strips.vel), spread evenly rather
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
`silk build --optimization speed --backend llvm` and run

```sh
taskset -c 3 python3 graphics/vector/bench/compare.py --api --backend llvm \
  --silk ../modules/build/x86_64-unknown-linux-gnu/release/graphics-vector-bench \
  --runs 5 --allow-differ strokes
```

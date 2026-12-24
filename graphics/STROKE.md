# Stroking

The stroker in [stroke_projective.silk](stroke_projective.silk), with
[stroke_curve.silk](stroke_curve.silk), [stroke_space_curve.silk](stroke_space_curve.silk),
[stroke_arcs.silk](stroke_arcs.silk) and [stroke_math.silk](stroke_math.silk), is a
line for line port of `lib/graphics/modules/vector/src/stroke*.silk` at modules
f87d615. Joins, caps, miter limits, dashes, arcs, curve offsetting and the
projective and space strokes follow the original Silk source step by step, and the f64
helpers in `stroke_math.silk` reproduce the original Silk's `silk.num.f64` rounding (sine and
cosine reduction, atan2, floor, min and max with the original Silk's NaN and signed zero
rules). The output is byte for byte the same as the original Silk's on both Silk backends.

## How exactness is checked

* The upstream stroke, arc, curve, projective, space and path metric tests are
  in the `stroke_*_tests.silk` files and run in `silk task check graphics both`.
* `silk task graphics scene both` paints the seven upstream GPU scenes on the
  CPU and requires the pixels to equal the original Silk's. This includes the dashed cubic
  and quadratic strokes of the `solids` scene, which differed in 83 pixels
  before this port.
* With the raster port, the vector API bench (`graphics/vector/api_bench`)
  draws the original Silk's bench scenes through `graphics.Stroker` and the strip
  rasterizer. All six images, including `strokes`, match the original Silk checksums.

## Performance

Milliseconds per frame, median of seven interleaved launches of 20 frames
each, with the fastest launch in brackets, `taskset -c 2` on a shared Linux
x86-64 VM on December 17 2026 (load average about 0.6 to 0.9). The original Silk is dev.119
built with `$ORIGINAL_SILK build --optimization speed --backend llvm`; Silk is release
716-c6d82654c2d9 at -O3, from main 13190c2. The host swings by about 20 percent
between launches for both compilers, so differences under about 10 percent in
the medians are noise.

| Workload | Original Silk LLVM | Silk LLVM | Silk direct |
|---|---:|---:|---:|
| Stroke only: 150 round-joined stars, outline built but not filled | 1.88 (1.48) | 1.87 (1.82) | 2.57 (2.01) |
| Bench `strokes` scene: stroke, fill and paint | 5.73 (5.09) | 6.28 (5.11) | 8.58 |

The stroke only variant is the upstream `strokes` scene with the fill and paint
calls removed, built from copies of the original Silk bench and of `api_bench`.

Round joins dominate: the same scene with miter joins takes 0.40 ms in Silk.
Before the stroker used module-local copies of `norm`, `min`, `max` and `sqrt`,
the stroke only time was 2.00 ms (27 percent slower than the original Silk). Silk 687 treats
`inline` as a hint that large callers ignore, and `std.math.sqrt` is always an
out-of-line call, so every norm in the arc subdivision was two calls. The local
copies perform the same operations in the same order, so the output bits did not
change. The stroke only times are level with the original Silk; most of the remaining gap
in the full scene median is the fill path, and the fastest launches are equal.

# CPU vector rasterizer

This independent Silk package adapts the CPU workloads from the original Silk's
`lib/graphics/modules/vector/bench`. Build a device-space `Path`, optionally
configure its clip on an empty path, append lines, quadratics or cubic Béziers, then use
`Rasterizer.fill` on premultiplied RGBA words. The rasterizer implicitly
closes an open contour. It clips in double precision before narrowing
when a clip is set. Both nonzero and even-odd winding are supported.

The shared [vector coverage package](../../vector_coverage) accumulates
analytic signed area differences into a reusable work buffer. It resolves constant solid runs in place. Closed
polyline strokes use round joins and the upstream subdivision tolerance.
Open polylines support butt caps and miter joins with a bevel fallback.
Single segments also support round caps.
Paint supports solid colors, linear and centered radial gradients with
padded stops and a 1,024-entry ramp, and affine, bilinear repeating images.
The image slice passed to fill is used only for repeating images.

Arbitrary cap and join combinations, dashes, two-circle radial
gradients, projective images, aliased coverage and the public strip
iterator remain outside this package. The [SVG path implementation](../../svg)
continues to use its existing rasterizer.

## Benchmark verification

From the repository root, with Silk on PATH or an absolute path in SILK,
run the following commands.

```sh
python3 graphics/vector/bench/compare.py --backend direct
python3 graphics/vector/bench/compare.py --backend llvm
```

The six seed-7 workloads use 512 × 512 pixels, opaque white clears and 20
frames. The reported value is element 10 after sorting the 20 durations,
matching original Silk. The runner writes the last frame of each case under
`build/vector/<backend>` and checks all six SHA-256 digests. The reference
files came from the original Silk's release LLVM build on Linux x86-64. Both Silk
backends matched all 6,291,456 bytes exactly in this environment.

Pass `--original /path/to/graphics-vector-bench --runs 4` to alternate execution
order with a prebuilt upstream binary. Use `--no-build` for repeated timing
runs after a successful build. A Silk/original ratio above 1 indicates a slowdown.
Avoid concurrent builds during measurements. The checksums establish
output fidelity for these scenes. Performance parity remains unverified.

## Coverage and sampling checks

`cd graphics/vector/tests` and run `silk run --backend=direct -O3` and
`silk run --backend=llvm -O3`. These compare four-pixel even-odd blends
with the scalar path using a constant gradient at several opacities.
They check fractional fills, quadratic segments and stroke endpoints,
and compare full-row draws with independent per-pixel image samples
under negative coordinates, wrapped edges and odd widths.

The optimized rasterizer carries the exact endpoint between adjacent
scanlines. Its even-odd solid path keeps prefix additions in order and
groups four independent opacity and source-over operations for SIMD.
`Paint.repeatSpan` composites a full-coverage prefix of a row and returns
the number of pixels consumed. It uses four-lane coordinate evaluation
for power-of-two image dimensions. The rasterizer shades the remaining
pixels, including non-power-of-two and extreme-coordinate cases, with
`Paint.sample` in a single pass.

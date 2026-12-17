# Filter primitives

[filter.vel](filter.vel), [filter_blend.vel](filter_blend.vel) and
[effects.vel](effects.vel) port `vector.filter` from
[graphics/modules/vector/src/filter.silk](https://github.com/silk-lang/modules/blob/f87d615/lib/graphics/modules/vector/src/filter.silk).
Pixels are premultiplied `0xRRGGBBAA` words in a caller-owned slice, and every
primitive takes the row width and a `Region`. Each Silk function that writes a
separate output has a counterpart, usually named `...From` or `...Within`.

## Coverage

All Silk primitives are present: flood, offset, merge, the Porter-Duff and
arithmetic composites, all sixteen feBlend modes with and without
compositing, color matrices (matrix, saturate, hueRotate, luminanceToAlpha),
component transfer (identity, table, discrete, linear, gamma), linearRGB and
sRGB conversion with tables, Gaussian blur plans (three boxes or a kernel),
erode and dilate, tile, convolution with all three edge modes and
preserveAlpha, displacement maps, turbulence and fractal noise with stitching,
and diffuse and specular lighting with distant, point and spot lights.

Silk's constants (`EDGE_WRAP`, `CHANNEL_R`, `MORPHOLOGY_DILATE`, `SATURATE` and
so on) are enums or named constructors here (`EdgeMode.Wrap`, `Channel.Red`,
`Morphology.Dilate`, `ColorMatrix.saturate`). feBlend uses `blendWithin` with
`compose` false for `blendWithoutCompositing`.

[filter_tests.vel](filter_tests.vel) ports all seventeen upstream tests in
filter_tests.silk.

## Byte comparison with Silk

Every primitive computes in the same precision and order as Silk, so outputs
are identical, not just close. [filter_cases.vel](filter_cases.vel) and
[filter_cases.silk](filter_cases.silk) run the same 157 calls (every blend
mode, edge mode, light kind, noise variant, and regions that clip, exceed or
miss the canvas) on two crops of the bench source. feBlend follows
layer.silk's f32 formulas in [filter_blend.vel](filter_blend.vel), since
`graphics.blend` keeps its f64 version for other callers.

Run the whole comparison with

```sh
sh graphics/filter_compare.sh ../modules [CPU] [RUNS]
```

It builds Silk's filter bench and the case program with both Silk backends,
builds the Vel versions with both Vel backends, checks that all nine bench
images and all 157 case outputs match Silk's LLVM bytes, and prints a timing
table. With Silk 0.1.0-dev.119 and Vel 687 every output matched on both
backends.

## Performance

Median milliseconds per 512 x 512 frame from
[filter_bench.vel](filter_bench.vel), a port of Silk's filter bench, over
three interleaved launches pinned to one CPU of a shared Linux x86-64 VM.
Other builds were running on the host, so differences under about 5 percent
are noise. Silk was built from modules f87d615 with 0.1.0-dev.119 and
`--release`; Vel with release 687 at `-O3`.

| Workload | Silk LLVM | Vel LLVM | Silk direct | Vel direct |
|---|---:|---:|---:|---:|
| blur4 | 4.647 | 5.000 | 33.916 | 6.746 |
| blur16 | 4.749 | 5.066 | 33.998 | 6.902 |
| saturate | 1.962 | 0.802 | 4.189 | 1.294 |
| dilate3 | 0.528 | 0.303 | 11.110 | 2.171 |
| gamma | 2.165 | 1.079 | 2.539 | 1.344 |
| sharpen | 10.448 | 6.731 | 28.034 | 9.544 |
| turbulence | 18.932 | 19.205 | 42.961 | 30.235 |
| lighting | 4.779 | 4.657 | 12.411 | 6.354 |
| displace | 1.606 | 0.893 | 2.505 | 0.959 |

Vel LLVM is faster on six workloads, level on turbulence and lighting, and
about 7 percent slower on the two blurs. Silk's blur slides explicit u32x4
sums over 16-column strips; the Vel blur walks one column at a time with
packed 64-bit sums. Vel's direct backend is faster than Silk's on every row.

Morphology needs `scratchWords(width, height)` words to take its fast path,
which widens power-of-two runs between two buffers so the byte loops
vectorize. With a single line of scratch it falls back to the slower
line-at-a-time method, which gives the same result.

# Filter primitives

[filter.silk](filter.silk), [filter_blend.silk](filter_blend.silk) and
[effects.silk](effects.silk) port `vector.filter` from
[graphics/modules/vector/src/filter.silk](https://github.com/silk-lang/modules/blob/f87d615/lib/graphics/modules/vector/src/filter.silk).
Pixels are premultiplied `0xRRGGBBAA` words in a caller-owned slice, and every
primitive takes the row width and a `Region`. Each original Silk function that writes a
separate output has a counterpart, usually named `...From` or `...Within`.

## Coverage

All original Silk primitives are present: flood, offset, merge, the Porter-Duff and
arithmetic composites, all sixteen feBlend modes with and without
compositing, color matrices (matrix, saturate, hueRotate, luminanceToAlpha),
component transfer (identity, table, discrete, linear, gamma), linearRGB and
sRGB conversion with tables, Gaussian blur plans (three boxes or a kernel),
erode and dilate, tile, convolution with all three edge modes and
preserveAlpha, displacement maps, turbulence and fractal noise with stitching,
and diffuse and specular lighting with distant, point and spot lights.

The original Silk's constants (`EDGE_WRAP`, `CHANNEL_R`, `MORPHOLOGY_DILATE`, `SATURATE` and
so on) are enums or named constructors here (`EdgeMode.Wrap`, `Channel.Red`,
`Morphology.Dilate`, `ColorMatrix.saturate`). feBlend uses `blendWithin` with
`compose` false for `blendWithoutCompositing`.

[filter_tests.silk](filter_tests.silk) ports all seventeen upstream tests in
filter_tests.silk.

## Byte comparison with the original Silk

Every primitive computes in the same precision and order as the original Silk, so outputs
are identical, not just close. [filter_cases.silk](filter_cases.silk) and
[filter_cases_original.silk](filter_cases_original.silk) run the same 157 calls (every blend
mode, edge mode, light kind, noise variant, and regions that clip, exceed or
miss the canvas) on two crops of the bench source. feBlend follows
layer.silk's f32 formulas in [filter_blend.silk](filter_blend.silk), since
`graphics.blend` keeps its f64 version for other callers.

Run the whole comparison with

```sh
sh graphics/filter_compare.sh ../modules [CPU] [RUNS]
```

It builds the original Silk's filter bench and the case program with both original Silk backends,
builds the Silk versions with both Silk backends, checks that all nine bench
images and all 157 case outputs match the original Silk's LLVM bytes, and prints a timing
table. With the original Silk 0.1.0-dev.119 and Silk 716-c6d82654c2d9 every output
matched on both backends.

## Performance

Median milliseconds per 512 x 512 frame from
[filter_bench.silk](filter_bench.silk), a port of the original Silk's filter bench, over
seven interleaved launches pinned to one CPU of a shared Linux x86-64 VM on
December 17 2026 (load average about 0.1 to 0.5). Compare within a run and
treat differences under about 5 percent as noise. The original Silk was built from modules
f87d615 with 0.1.0-dev.119 and `--release`; Silk with release 716-c6d82654c2d9
at `-O3`, from main 13190c2.

| Workload | Original Silk LLVM | Silk LLVM | Original Silk direct | Silk direct |
|---|---:|---:|---:|---:|
| blur4 | 5.254 | 4.682 | 39.980 | 5.066 |
| blur16 | 5.372 | 4.560 | 36.592 | 5.190 |
| saturate | 2.296 | 0.957 | 4.980 | 1.359 |
| dilate3 | 0.592 | 0.367 | 13.270 | 2.889 |
| gamma | 2.551 | 1.393 | 3.010 | 1.456 |
| sharpen | 12.368 | 7.994 | 33.223 | 9.760 |
| turbulence | 22.359 | 22.851 | 50.912 | 32.724 |
| lighting | 5.576 | 4.709 | 14.149 | 5.869 |
| displace | 1.919 | 1.073 | 3.025 | 0.947 |

Silk LLVM is faster than the original Silk LLVM on eight workloads and level on turbulence
(2 percent, within the noise). Silk's direct backend is faster than the original Silk's on
every row.

The blur follows the original Silk's structure. Rows are copied into a byte buffer padded
with transparent pixels and slid over one pixel (four lanes) per step; columns
go STRIP (16) at a time, so each step of the vertical passes adds and removes
64 lanes, which LLVM vectorizes. Sums stay below 256 times the box size, so a
32-bit reciprocal gives the exact quotient for boxes under 4096 samples, and
the last pass of each line writes straight back into the pixels. Before this
change the two blurs were about 7 percent slower than the original Silk on LLVM. The blur
needs `scratchWords(width, height)` words for this path (enough while the
blur's reach is at most the region's height); with less, or a single line,
it falls back to the line-at-a-time method, which gives the same bytes.

`blurMask(width, mask, scratch, sigmaX, sigmaY)` runs the same passes over a
one-byte-per-pixel mask and gives each byte the result that channel would get
from `gaussianBlur`, at a quarter of the work. `maskScratchWords` gives its
scratch size. The CPU scene uses it for box shadows, whose field is a single
alpha lane.

Morphology needs `scratchWords(width, height)` words to take its fast path,
which widens power-of-two runs between two buffers so the byte loops
vectorize. With a single line of scratch it falls back to the slower
line-at-a-time method, which gives the same result.

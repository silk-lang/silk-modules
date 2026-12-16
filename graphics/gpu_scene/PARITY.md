# GPU scenes compared with Silk

This note records how `graphics/gpu_scene` compares with
`lib/graphics/modules/gpu_scene` at modules `f87d615`. It was measured on
2026-12-16 with Vel release 687-5adadacfbff2 and Silk 0.1.0-dev.119 on
x86-64 Linux, with the pinned Dawn release on Mesa Lavapipe.

## Features

| Silk | Vel | State |
|---|---|---|
| `Scene` streams: runs, alphas, paints, ramps, commands | `Scene` with the same five streams and layouts | Same bytes for six of the seven upstream scenes, see below |
| `fill`, `fillGradient`, `fillImage` on vector coverage and paints | `fillCoverage`, `fillVectorGradient`, `fillVectorImage` take `graphics.Coverage`, `graphics.Gradient` and `graphics.ImagePattern` | Ported. The older `fill`, `fillGradient` and `fillImage` on the package's own `Coverage` remain for callers that rasterize themselves |
| `pushLayer`, `popLayer` in 16 blend modes, `popMask` alpha and luminance with clip intersection | Same, with range checks that return `InvalidState` | Ported |
| `SceneRenderer.make`, `encode`, `render`, pooled layers and uniforms | Same. A pop swaps the parent with a spare texture where Silk copies it | Ported |
| `SceneRenderer.requiredFeatures` and the strict-math scene shader | `requiredFeatures(adapterHasStrictMath)` and `STRICT_MATH`. The scene pipeline uses `Device.strictShader` when the device enabled the feature | Ported. Lavapipe does not offer the feature, so only the default path ran here |
| 16 filter operations and both color conversions | Same shader and parameters | Ported, 71 upstream comparisons |
| `gaussianBlur` with `vector.filter.BlurPlan` | `gaussianBlurPlanned` takes `graphics.BlurPlan`. `gaussianBlur` keeps the package's own plan | Ported |
| `displacementMap` with a table | `displacementMapTable`. `displacementMap` takes a scale | Ported |
| `turbulence` with a prepared `Turbulence` | `turbulenceWithNoise` takes `graphics.Noise`. `turbulence` takes a seed | Ported |
| `FilterImage.write(pixmap)` | `writePixmap`. `write` takes bytes | Ported |
| WGSL sources | Byte-identical files, checked by `vel task graphics shaders` | Same |

## Tests

`vel task graphics scene both` runs [the test package](tests/main.vel) on
both backends at `-O3`. It makes 100 full-frame comparisons of 49,152
channels each.

* 79 comparisons render the upstream recordings and filters and compare
  them with the Silk CPU output at the upstream tolerances.
* 7 rebuild the recordings through the package's own recorder.
* 7 build the upstream scenes from Vel paths, strokes and the strip
  rasterizer in [vector.vel](tests/vector.vel), paint them with the Vel
  CPU fill and compare the GPU with that CPU image. This is the upstream
  test itself. For six scenes the Vel CPU pixels and all five scene streams
  are required to equal the Silk bytes.
* 7 repeat blur, displacement and turbulence through the entry points
  that share plans and tables with the CPU filter.

The two filter source images are also built with the Vel rasterizer and must
equal the Silk sources byte for byte.

## Remaining differences

* The first scene (`solids`) differs from Silk in 83 pixels by at most five
  levels. All of them lie on the dashed cubic and quadratic stroke, so the
  cause is curve offsetting in the Vel stroker, not this package. The test
  bounds the difference and prints it. It should be tightened to equality
  once the stroker matches.
* The strict-math path needs a Metal device to exercise. It compiles and is
  selected by feature here, but has not run.
* Silk also type checks this package for `wasm32`, where its WebGPU package
  uses the browser. The Vel `webgpu` package loads Dawn at run time and has
  no browser backend, so this package is native only.
* `encode` records into the device's active encoder. Silk passes the encoder
  explicitly. The effect is the same: one scene per renderer per submission.

## Performance

[bench.vel](tests/bench.vel) and the Silk program written by
[silk_bench.py](tests/silk_bench.py) run the same loops on the same scenes.
Both were pinned to one CPU with `taskset -c 2`, which also holds Lavapipe's
workers, on a shared four-core VM. The table has medians of seven interleaved
launches in microseconds.

| Measurement | Silk LLVM speed | Vel LLVM -O3 | Vel direct -O3 | Vel LLVM / Silk |
|---|---:|---:|---:|---:|
| Record 300 fills, 10 layers | 461.3 | 134.6 | 298.0 | 0.29 |
| Solids, encode and submit | 43.2 | 21.9 | 31.6 | 0.51 |
| Solids, frame with readback | 264.4 | 262.2 | 258.8 | 0.99 |
| Gradients, encode and submit | 12.0 | 11.7 | 11.6 | 0.98 |
| Gradients, frame with readback | 326.4 | 324.4 | 323.1 | 0.99 |
| Layers, encode and submit | 681.6 | 634.0 | 640.0 | 0.93 |
| Layers, frame with readback | 5989.4 | 6130.8 | 6157.7 | 1.02 |
| Projective images, encode and submit | 11.1 | 10.7 | 11.2 | 0.96 |
| Projective images, frame with readback | 480.2 | 473.6 | 474.4 | 0.99 |
| Four-filter chain, encode and submit | 151.8 | 113.3 | 133.3 | 0.75 |
| Four-filter chain, frame with readback | 4403.0 | 4327.5 | 4343.3 | 0.98 |

"Record" clears a scene and records 200 solid fills in ten layers, 50
gradients and 50 images of one star coverage. Both recorders produced
701,400 bytes of runs and ramps per round. "Encode and submit" is
`SceneRenderer.render` or the filter passes up to the submit. A frame adds
the copy to a mapped buffer, which waits for the software rasterizer. Frame
times are therefore dominated by Lavapipe and say little about either
language. The layers frame is 2 to 3 percent slower in Vel, within the
spread between launches on this host.

To repeat the measurement from the repository root:

```sh
vel task graphics prepare
(cd graphics/gpu_scene/tests && vel build --backend=llvm -O3)
python3 graphics/gpu_scene/tests/silk_bench.py ../modules build/gpu_scene_silk_bench
(cd build/gpu_scene_silk_bench && silk build --optimization speed --ignore-warnings)
cd graphics/gpu_scene/tests
taskset -c 2 .vel-cache/out/graphics_gpu_scene_tests bench
taskset -c 2 ../../../build/gpu_scene_silk_bench/build/x86_64-unknown-linux-gnu/release/graphics-gpu-scene-bench
```

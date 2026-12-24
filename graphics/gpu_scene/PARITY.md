# GPU scenes compared with the original Silk

This note records how `graphics/gpu_scene` compares with
`lib/graphics/modules/gpu_scene` at modules `f87d615`. It was measured on
2026-12-16 with Silk release 687-5adadacfbff2 and the original Silk 0.1.0-dev.119 on
x86-64 Linux, with the pinned Dawn release on Mesa Lavapipe.

## Features

| Original Silk | Silk | State |
|---|---|---|
| `Scene` streams: runs, alphas, paints, ramps, commands | `Scene` with the same five streams and layouts | Same bytes for all seven upstream scenes |
| `fill`, `fillGradient`, `fillImage` on vector coverage and paints | `fillCoverage`, `fillVectorGradient`, `fillVectorImage` take `graphics.Coverage`, `graphics.Gradient` and `graphics.ImagePattern` | Ported. The older `fill`, `fillGradient` and `fillImage` on the package's own `Coverage` remain for callers that rasterize themselves |
| `pushLayer`, `popLayer` in 16 blend modes, `popMask` alpha and luminance with clip intersection | Same, with range checks that return `InvalidState` | Ported |
| `SceneRenderer.make`, `encode`, `render`, pooled layers and uniforms | Same. A pop swaps the parent with a spare texture where the original Silk copies it | Ported |
| `SceneRenderer.requiredFeatures` and the strict-math scene shader | `requiredFeatures(adapterHasStrictMath)` and `STRICT_MATH`. The scene pipeline uses `Device.strictShader` when the device enabled the feature | Ported. Lavapipe does not offer the feature, so only the default path ran here. On wasm32 both follow the original Silk: no features and the plain shader module |
| 16 filter operations and both color conversions | Same shader and parameters | Ported, 71 upstream comparisons |
| `gaussianBlur` with `vector.filter.BlurPlan` | `gaussianBlurPlanned` takes `graphics.BlurPlan`. `gaussianBlur` keeps the package's own plan | Ported |
| `displacementMap` with a table | `displacementMapTable`. `displacementMap` takes a scale | Ported |
| `turbulence` with a prepared `Turbulence` | `turbulenceWithNoise` takes `graphics.Noise`. `turbulence` takes a seed | Ported |
| `FilterImage.write(pixmap)` | `writePixmap`. `write` takes bytes | Ported |
| WGSL sources | Byte-identical files, checked by `silk task graphics shaders` | Same |

## Tests

`silk task graphics scene both` runs [the test package](tests/main.silk) on
both backends at `-O3`. It makes 100 full-frame comparisons of 49,152
channels each.

* 79 comparisons render the upstream recordings and filters and compare
  them with the original Silk CPU output at the upstream tolerances.
* 7 rebuild the recordings through the package's own recorder.
* 7 build the upstream scenes from Silk paths, strokes and the strip
  rasterizer in [vector.silk](tests/vector.silk), paint them with the Silk
  CPU fill and compare the GPU with that CPU image. This is the upstream
  test itself. For all seven scenes the Silk CPU pixels and all five scene streams
  are required to equal the original Silk bytes.
* 7 repeat blur, displacement and turbulence through the entry points
  that share plans and tables with the CPU filter.

The two filter source images are also built with the Silk rasterizer and must
equal the original Silk sources byte for byte. All seven scenes, including the
dashed curve strokes of `solids`, equal the original Silk's CPU pixels exactly.

### Browser

`silk task graphics scene-browser both` builds [the browser guest](browser/main.silk)
for `wasm32-unknown-unknown` with each backend and runs it in Chromium with
WebGPU. `silk task graphics browser` includes it. The guest runs the same
[suite](tests/suite.silk) as the native test, so the scenes, recordings, Silk
vector scenes, filters, CPU byte checks and tolerances are shared. Only the
device and the readback differ:

* The device comes from `DeviceRequest` with the WebGPU backend type, through
  the C-ABI host in [gpu/browser/host.mjs](../../gpu/browser/host.mjs).
* A browser cannot block on `mapAsync`. Each comparison copies its texture
  into its own readback buffer, so the whole suite is submitted first. The
  host then calls `scene_poll` once per turn of its event loop, and the guest
  maps one buffer at a time with `Device.startMapRead` and judges it.

On 2026-12-17, with Silk 712-4554a05bf422 and the CI release 690-18b32ddd7ddb,
in Chromium 158 on SwiftShader,
all 100 comparisons passed with both backends. The Silk CPU pixels and scene
streams built in WebAssembly equal the original Silk bytes as natively. The browser
differs from the original Silk CPU output in the same places as Lavapipe, and at most
by one in every channel: projective images and gradients, turbulence and
specular lighting, plus feBlend without compositing (comparison 57, two
channels by one, tolerance 1).

## Remaining differences

* The strict-math path needs a Metal device to exercise. It compiles and is
  selected by feature here, but has not run.
* The original Silk type checks this package for `wasm32`. Silk builds it for `wasm32`
  with both backends and runs the upstream comparisons in Chromium. Other
  browsers and hardware GPUs have not been run.
* `encode` records into the device's active encoder. The original Silk passes the encoder
  explicitly. The effect is the same: one scene per renderer per submission.

## Performance

[bench.silk](tests/bench.silk) and the original Silk program written by
[original_bench.py](tests/original_bench.py) run the same loops on the same scenes.
Both were pinned to one CPU with `taskset -c 2`, which also holds Lavapipe's
workers, on a shared four-core VM, on December 17 2026 (load average about
0.8 to 1.1). Silk is release 716-c6d82654c2d9 from main 13190c2; the original Silk is
0.1.0-dev.119. The table has medians of seven interleaved launches in
microseconds.

| Measurement | Original Silk LLVM speed | Silk LLVM -O3 | Silk direct -O3 | Silk LLVM / the original Silk |
|---|---:|---:|---:|---:|
| Record 300 fills, 10 layers | 557.3 | 78.0 | 350.3 | 0.14 |
| Solids, encode and submit | 44.4 | 42.6 | 44.5 | 0.96 |
| Solids, frame with readback | 326.9 | 293.5 | 310.2 | 0.90 |
| Gradients, encode and submit | 14.3 | 12.3 | 12.8 | 0.86 |
| Gradients, frame with readback | 390.7 | 398.1 | 391.9 | 1.02 |
| Layers, encode and submit | 806.1 | 783.5 | 699.1 | 0.97 |
| Layers, frame with readback | 6975 | 6734 | 7343 | 0.97 |
| Projective images, encode and submit | 13.8 | 12.4 | 13.5 | 0.90 |
| Projective images, frame with readback | 575.3 | 544.7 | 569.3 | 0.95 |
| Four-filter chain, encode and submit | 202.3 | 266.1 | 215.3 | 1.32 |
| Four-filter chain, frame with readback | 5168 | 5275 | 5239 | 1.02 |

"Record" clears a scene and records 200 solid fills in ten layers, 50
gradients and 50 images of one star coverage. Both recorders produced
701,400 bytes of runs and ramps per round. "Encode and submit" is
`SceneRenderer.render` or the filter passes up to the submit. A frame adds
the copy to a mapped buffer, which waits for the software rasterizer. Frame
times are therefore dominated by Lavapipe and say little about either
language. The four-filter submit is the one Silk LLVM row behind the original Silk, but it
is Lavapipe noise: a second batch of nine launches gave medians of 199 (the original Silk),
210 (Silk LLVM) and 189 (Silk direct), fastest launches of 166, 147 and 144,
and solids submit at 43.2, 23.9 and 22.6. The earlier run had Silk LLVM at
0.75 times the original Silk on the filter row.

To repeat the measurement from the repository root:

```sh
silk task graphics prepare
(cd graphics/gpu_scene/tests && silk build --backend=llvm -O3)
python3 graphics/gpu_scene/tests/original_bench.py ../modules build/gpu_scene_original_bench
(cd build/gpu_scene_original_bench && $ORIGINAL_SILK build --optimization speed --ignore-warnings)
cd graphics/gpu_scene/tests
taskset -c 2 .silk-cache/out/graphics_gpu_scene_tests bench
taskset -c 2 ../../../build/gpu_scene_original_bench/build/x86_64-unknown-linux-gnu/release/graphics-gpu-scene-bench
```

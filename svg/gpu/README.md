# SVG scenes on WebGPU

This package adapts [Silk SVG GPU](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/modules/gpu) to the Vel [SVG display list](../display.vel) and [GPU scene renderer](../../graphics/gpu_scene/). Add a path dependency named `svg_gpu` on this directory. The [test manifest](tests/vel.toml) shows the related imports.

1. Call `svg.record(a, source, width, height, faces)` to resolve markup, fonts and geometry. Inspect `list.lowering` for counts of solid, gradient, image, mask and layer operations.
2. For repeated drawing call `svg_gpu.record(&list, &mut scene)`. This replaces the scene on success. Its paint data and coverage runs are independent of the list and the original source. Supply an allocator that survives the scene. The lower-level `SceneCanvas` supports appending to a scene of matching dimensions through `lower`.
3. Call `renderer.render(&mut device, &scene, view, background)` with a straight RGBA background and a single-sample RGBA8Unorm texture view of matching dimensions. To lower and submit once over transparency, call `svg_gpu.render(&mut renderer, &mut device, &list, view)`. Both submission paths require an idle command encoder. They return before the GPU completes.

## Division of work

The CPU scan converter emits nonoverlapping coverage runs for each shape. The GPU applies solid colors, linear or radial gradients, image and repeating pattern paint, layer opacity, masks and blend modes. Clip and mask coverage comes from the CPU. Input images are sampled at the output resolution before upload. Patterns share rasterized cells across compatible subjects. Filter subtrees, hatch paints, mesh gradients, marker groups, nested SVG viewports, symbol instances and text with advanced paint are rasterized before compositing. Linear-light compositing can use a CPU-rendered isolated opacity group. Otherwise it requires a full CPU render, as does a filter reading the backdrop. `fallbacks` counts CPU-rendered ranges and `whole` flags a full fallback. The count excludes raster image sampling and mask generation.

## Verification

Prepare [Dawn](../../gpu/README.md) once with `sh gpu/prepare.sh` from the repository root. Run with a Vulkan adapter. For Chromium SwiftShader set `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json`.

```sh
cd svg/gpu/tests
vel run --backend=direct -O3
vel run --backend=llvm -O3
```

[The test](tests/main.vel) submits 637 inputs at their declared sizes, including 567 [SVG fixture inputs](../fixtures/) and 70 [additional harness cases](../render_harness/fixtures.pairs). The first group includes 63 sampled animation cases. It reads every RGBA8 channel back under WebGPU validation and compares against immediate CPU rendering, with a tolerance of two channel levels. The separate CPU suite compares inputs against reference SVGs. In local SwiftShader runs both optimized backends reproduced all 637 CPU images exactly, with 103 masks and 236 CPU ranges including ten whole documents. Other drivers can round differently. Physical GPU performance and Silk throughput parity are unverified.

# SVG scenes on WebGPU

This package adapts [the original Silk SVG GPU](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/modules/gpu) to the Silk [SVG display list](../display.silk) and [GPU scene renderer](../../graphics/gpu_scene/). Add a path dependency named `svg_gpu` on this directory. The [test manifest](tests/silk.toml) shows the related imports.

1. Call `svg.record(a, source, width, height, faces)` to resolve markup, fonts and geometry. Inspect `list.lowering` for counts of solid, gradient, image, mask and layer operations.
2. For repeated drawing call `svg_gpu.record(&list, &mut scene)`. This replaces the scene on success. Its paint data and coverage runs are independent of the list and the original source. Supply an allocator that survives the scene. The lower-level `SceneCanvas` supports appending to a scene of matching dimensions through `lower`.
3. Call `renderer.render(&mut device, &scene, view, background)` with a straight RGBA background and a single-sample RGBA8Unorm texture view of matching dimensions. To lower and submit once over transparency, call `svg_gpu.render(&mut renderer, &mut device, &list, view)`. Both submission paths require an idle command encoder. They return before the GPU completes.

## Division of work

The CPU scan converter emits nonoverlapping coverage runs for each shape. The GPU applies solid colors, linear or radial gradients, image and repeating pattern paint, layer opacity, masks and blend modes. Clip and mask coverage comes from the CPU. Input images are sampled at the output resolution before upload. Patterns share rasterized cells across compatible subjects. Mesh gradients and hatches are rasterized as device images and painted through the shape coverage. Nested SVG viewports, symbol instances and markers record their content with half-plane viewport clips, as the CPU renderer draws them. Text records decorations, glyph-cell paint boxes and paint order. A normal group around one paint scales its coverage by the group mask and opacity instead of opening a layer.

These parts still render on the CPU, as in [lower.silk](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/modules/raster/src/lower.silk) unless noted:

- An element with a filter that applies. An ignored filter list draws the element without it, and a filter with an empty region draws nothing.
- An SVG document drawn by `image`.
- SVG and COLR color glyphs, each on its own.
- Linear-light compositing in the document. An enclosing opacity group falls back on its own. Otherwise the whole document renders on the CPU. Linear-light content of patterns, masks and clip paths needs neither.
- A filter that reads the backdrop, which renders the whole document on the CPU.
- An element with a CSS 3D transform or perspective. The original Silk records these with projective coverage. Here the recorder and the GPU brushes have no projective path yet.
- A `use` of a `data:` SVG document. The original Silk records it. Here its element indices and pattern cell keys belong to the other document, so recording it needs separate hit targets and cell keys.

`fallbacks` counts CPU-rendered ranges and `whole` flags a full fallback. `reasons` counts ranges by `Fallback` kind, and a whole fallback counts once. The count excludes raster image sampling and mask generation.

On the 650 test inputs:

| Renderer | CPU ranges | Documents with ranges | Whole documents |
| --- | ---: | ---: | ---: |
| Silk before this work | 236, counting whole documents | not measured | 10 |
| Silk now | 180 | 174 | 8 |
| Original Silk | 191 | 186 | 8 |

Silk ranges now are 141 filters, 29 embedded SVG images, 5 projective transforms, 4 color glyphs and 1 external use. The 8 whole documents are 7 backdrop filters and 1 linear-light document, the same documents as in the original Silk. The original Silk alone falls back on 17 documents with CSS mask compositing, a linear-light luminance mask, SVG images in masks or a data URL with whitespace. Silk alone falls back on 4 projective documents and 1 external use.

## Throughput

[bench/compare.py](bench/compare.py) writes the test inputs to `build/svg-gpu-bench`, then times recording, lowering and one GPU render with readback per document. It runs [bench/main.silk](bench/main.silk) on both backends and, with `--original-lib`, [the original Silk counterpart](bench/silk/src/main.silk) built against an original Silk modules checkout.

```sh
python3 svg/gpu/bench/compare.py --iterations 5 --original-lib /path/to/modules/lib
```

Medians of five iterations per document on lavapipe (Mesa 25.2, 4 cores), with GPU time covering scene upload, submission and readback:

| Renderer | Record median us | Lower median us | GPU median us | Lower total ms | GPU total ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Silk direct | 104 | 5 | 255 | 9 | 198 |
| Silk llvm | 82 | 3 | 250 | 6 | 192 |
| Original Silk | 172 | 16 | 353 | 39 | 366 |

Before the layer folding, Silk GPU totals were about 300 ms. Run-to-run variation on lavapipe is about 20 percent per document. Physical GPU performance is unverified.

## Verification

Prepare [Dawn](../../gpu/README.md) once with `sh gpu/prepare.sh` from the repository root. Run with a Vulkan adapter. For Chromium SwiftShader set `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json`.

```sh
cd svg/gpu/tests
silk run --backend=direct -O3
silk run --backend=llvm -O3
```

[The test](tests/main.silk) submits 650 inputs at their declared sizes, from the [SVG fixture inputs](../fixtures/) and the [additional harness cases](../render_harness/fixtures.pairs). The first group includes 63 sampled animation cases. It reads every RGBA8 channel back under WebGPU validation and compares against immediate CPU rendering, with a tolerance of two channel levels. The separate CPU suite compares inputs against reference SVGs. On lavapipe both optimized backends reproduce all 650 CPU images exactly, with 104 masks and 180 CPU ranges plus 8 whole documents. Other drivers can round differently.

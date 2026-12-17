# Parity with Silk's ui_renderer

This package follows Silk's `lib/graphics/modules/ui_renderer` (renderer, instances, blur, draws, readback, atlas textures, text, compare, shaders, fixtures, tests and bench). This note records how the two compare in features and speed, and what is still different.

## Performance

Both benchmarks draw the same two frames: the dense 1280 by 800 frame with 3,521 primitives, and the layered 2080 by 1440 frame with 50 isolated layers (151 primitives). Each number is the median over the timed frames, in milliseconds. `build` paints and finishes the scene on the CPU, `encode` packs, uploads and records the frame, and `frame` encodes, submits and waits for the GPU. Measured on 2026-12-16 in a 4-core cloud container on lavapipe (software Vulkan), pinned to one core with `taskset -c 3`, two runs each.

| Measure | Silk (speed) | Vel LLVM -O3 | Vel Direct -O3 |
| --- | --- | --- | --- |
| build | 2.52 to 2.58 | 1.81 to 1.86 | 4.55 to 4.63 |
| encode | 0.26 to 0.31 | 0.33 to 0.37 | 0.44 to 0.55 |
| frame | 98.5 to 99.7 | 97.8 to 99.9 | 98.5 to 100.4 |
| layers-build | 0.089 to 0.095 | 0.065 to 0.078 | 0.118 to 0.125 |
| layers-encode | 0.100 to 0.111 | 0.100 to 0.136 | 0.130 to 0.152 |
| layers-frame | 144.4 to 145.2 | 143.8 to 147.2 | 145.0 to 146.4 |

GPU frame times match within noise on both backends. Encoding on the CPU is within about 20 percent of Silk on LLVM. The Direct backend's slower `build` is scene construction in the shared graphics package, not this renderer.

Commands:

```sh
cd graphics/ui_renderer/bench
vel run --backend=llvm -O3
vel run --backend=direct -O3
# Silk, from a modules checkout:
cd lib/graphics/modules/ui_renderer/bench && silk build --optimization speed --ignore-warnings
```

Three changes closed the gap. Plain layers that are only translated or faded are drawn straight into their parent's pass through the transform buffer, as Silk inlines them, instead of through a page of their own (this took layers-frame from 274 to 145 ms on LLVM). Bind groups are made once per kind, page and texture in a frame, and adjacent draws that share them are merged into one draw call, as Silk's draw batching does. Packing skips corner fitting for glyphs and underlines.

## Ported

The renderer draws quads, shadows, underlines, glyphs, images and A8 paths from per-kind instance buffers, with placements in a separate stream so scrolling rewrites one small buffer. Pages hold only the scene pixels their layers cover and come from a texture pool rounded to 64 pixels. Isolated layers that do not overlap share a page and a pass. Layer masks (rounded, inverse), opacity, the sixteen blend modes, color matrices, source and backdrop blur (halved through pooled textures, as Silk's blur pyramid), affine transforms, scroll groups drawn inline, compositor scrolls (`setScrolls`), layer overrides (`setLayerOverrides`), retained instances (`reuseInstances`), surfaces drawn from external views, text gamma and contrast correction, readable encoding, overlays and surface presentation are all in place. The upstream tests are ported in `fixtures/tests/main.vel`: every fixture in both formats, drawn and read back, gradient stops, kept instances, rescrolls with upload counts, overrides, offscreen transform layers, surfaces, text correction, and the format and readback helpers (`pickFormat`, `isBgra`, `readbackStride`, `readbackSize`).

## Not yet the same

1. Silk inlines any plain layer with an invertible affine transform. Here only translated layers are inlined; rotated, scaled and skewed layers still get a page. The reason is the CPU reference in `graphics/scene_cpu.vel`, which composites a transformed layer by sampling its texture, so an inline analytic draw differs at edges by more than the fixture tolerance (max 59 on the `transformed` fixture). Inlining them needs the CPU reference to draw them the same way.
2. `TextSettings.default()` is spelled `TextSettings.defaults()`, because `default` cannot be a function name in Vel.
3. Silk's `copyOut` and `unpack` readback helpers are not separate functions here; the tests read back with `Device.readBuffer`.
4. Projective transforms, non-sRGB gradient interpolation, subpixel glyph correction and backdrop blur combined with a mask on one layer are not supported here. These were not rechecked against Silk in this pass.

# Parity with Silk's ui_renderer

This package follows Silk's `lib/graphics/modules/ui_renderer` (renderer, instances, blur, draws, readback, atlas textures, text, compare, shaders, fixtures, tests and bench). This note records how the two compare in features and speed, and what is still different.

## Performance

Both benchmarks draw the same two frames: the dense 1280 by 800 frame with 3,521 primitives, and the layered 2080 by 1440 frame with 50 isolated layers (151 primitives). Each number is the median over the timed frames, in milliseconds. `build` paints and finishes the scene on the CPU, `encode` packs, uploads and records the frame, and `frame` encodes, submits and waits for the GPU. Measured on 2026-12-17 in a 4-core cloud container on lavapipe (software Vulkan), pinned to one core with `taskset -c 3`, two runs each, while other builds ran on the remaining cores, so GPU frame times are noisier than CPU times.

| Measure | Silk (speed) | Vel LLVM -O3 | Vel Direct -O3 |
| --- | --- | --- | --- |
| build | 3.11 to 3.17 | 2.10 to 2.17 | 5.40 to 5.47 |
| encode | 0.32 to 0.33 | 0.37 to 0.39 | 0.47 to 0.49 |
| frame | 130 to 249 | 118 to 236 | 118 to 120 |
| layers-build | 0.102 to 0.104 | 0.081 to 0.083 | 0.138 to 0.154 |
| layers-encode | 0.109 to 0.117 | 0.105 to 0.106 | 0.127 to 0.131 |
| layers-frame | 162 to 352 | 171 to 178 | 171 to 175 |

Three runs each, pinned to one CPU with taskset on a shared host, after the third pass (root bind groups kept across frames, pass state set only on change, local packing helpers). Frame times are GPU work on Lavapipe and swing by 2x between runs for both compilers, so they only show that neither side is consistently slower. Layered encoding is now level with or faster than Silk on LLVM and within about 15 percent on Direct. Dense encoding is about 1.15 to 1.2 times Silk on LLVM (was 1.3) and about 1.45 to 1.5 times on Direct (was 1.7 to 1.8). Building with `--cfg uirProfile` prints per-phase timings: on Direct the dense frame spends about 0.29 ms packing 3,521 instances and 0.14 ms recording 163 draws, most of it in Dawn calls, so the remaining Direct gap is mostly code generation in the packing loop. The Direct backend's slower `build` is scene construction in the shared graphics package, not this renderer.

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

The renderer draws quads, shadows, underlines, glyphs, images and A8 paths from per-kind instance buffers, with placements in a separate stream so scrolling rewrites one small buffer. Pages hold only the scene pixels their layers cover and come from a texture pool rounded to 64 pixels. Isolated layers that do not overlap share a page and a pass. Layer masks (rounded, inverse), opacity, the sixteen blend modes and four Porter-Duff group modes, color matrices, source and backdrop blur (halved through pooled textures, as Silk's blur pyramid), affine and perspective transforms, scroll groups drawn inline, compositor scrolls (`setScrolls`), layer overrides (`setLayerOverrides`), retained instances (`reuseInstances`), surfaces drawn from external views, text gamma and contrast correction, readable encoding, overlays and surface presentation are all in place. The upstream tests are ported in `fixtures/tests/main.vel`: every fixture in both formats, drawn and read back, gradient stops, kept instances, rescrolls with upload counts, overrides, offscreen transform layers, surfaces, text correction, and the format and readback helpers (`pickFormat`, `isBgra`, `readbackStride`, `readbackSize`, `copyOut`, `unpack`).

## Closed in the second pass

1. Any plain layer with an invertible affine transform (rotated, scaled, skewed) is drawn inline in its parent's pass, as Silk does. The `transformed` fixture is now Silk's: its third layer has a perspective matrix (`pushProjectiveLayer`).
2. Perspective layers keep a page and composite through the inverse 3x3 matrix, as Silk's `Mapping` does (`graphics/instances.vel` `inverseRows` and `mapping`, shared with the browser bridge). The `transformed` fixture passes at max 44 against the CPU reference (tolerance 48), on native and in Chromium.
3. Backdrop blur combined with a mask on one layer works: the layer is first cut to its mask, then composited over the blurred backdrop, natively and in the browser host. The `masks` and `effects` fixtures now use Silk's exact content (one layer with shadow, mask and backdrop blur; Silk's contrast, brightness and saturate color filter).
4. The Porter-Duff group modes (`PlusLighter`, `SourceIn`, `SourceOut`, `Xor`) are in `graphics.Blend` and the CPU reference, matching `blend.wgsl`, and the `nested` fixture is Silk's, including a clipped image. Image sprites now honor `clippedTo` on the GPU.
5. Silk's `copyOut` and `unpack` readback helpers are exported from `readback.vel` and used by the native tests.

## Not yet the same

1. `TextSettings.default()` is spelled `TextSettings.defaults()`, because `default` cannot be a function name in Vel.
2. Non-sRGB gradient interpolation gives the same pixels by another route: `graphics/scene_gradients.vel` expands each stop pair into sRGB stops, where Silk keeps the stops and an interpolation field and builds a ramp per pair. The output matches; the stop buffers are larger here for non-sRGB gradients.
3. Subpixel glyphs are handled as in Silk (atlas kinds monochrome, subpixel and polychrome, with subpixel and color tiles in RGBA textures). There is no separate subpixel correction step in Silk to port.
4. Dense encoding is 1.45 to 1.5 times Silk on Direct and 1.15 to 1.2 times on LLVM (see above).

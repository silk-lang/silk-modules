# Parity with the original Silk's ui_renderer

This package follows the original Silk's `lib/graphics/modules/ui_renderer` (renderer, instances, blur, draws, readback, atlas textures, text, compare, shaders, fixtures, tests and bench). This note records how the two compare in features and speed, and what is still different.

## Performance

Both benchmarks draw the same two frames: the dense 1280 by 800 frame with 3,521 primitives, and the layered 2080 by 1440 frame with 50 isolated layers (151 primitives). Each number is the median over the timed frames, in milliseconds. `build` paints and finishes the scene on the CPU, `encode` packs, uploads and records the frame, and `frame` encodes, submits and waits for the GPU. Measured in a 4-core cloud container on lavapipe (software Vulkan).

| Measure | Original Silk (speed) | Silk LLVM -O3 | Ratio | Silk Direct -O3 | Ratio |
| --- | ---: | ---: | ---: | ---: | ---: |
| build | 2.966 | 2.138 | 0.72 | 3.624 | 1.22 |
| encode | 0.306 | 0.276 | 0.90 | 0.356 | 1.16 |
| layers-build | 0.102 | 0.081 | 0.80 | 0.107 | 1.05 |
| layers-encode | 0.113 | 0.099 | 0.87 | 0.125 | 1.10 |

Medians of seven interleaved runs each on December 17 2026, pinned to one CPU with `taskset -c 2` on a shared host (load about 0.9 to 1.0), with Silk release 716-c6d82654c2d9 from main 13190c2 and the original Silk 0.1.0-dev.119. GPU frame times are Lavapipe work and came out level for all three (dense frame 116.0, 116.8 and 114.4 ms; layered frame 170.7, 170.7 and 169.2 ms for the original Silk, Silk LLVM and Silk Direct). Dense encoding is 0.9 times the original Silk on LLVM and about 1.15 times on Direct. Layered encoding is faster than the original Silk on LLVM and within about 10 percent on Direct.

The fourth pass changed packing. The dense fixture now adds its cards through the typed adders, as the original Silk's fixture does, so `Scene.finish` keeps the original Silk's per-kind lists, and the packing loop reads those compact records (`Scene.glyphs`, `quads`, `shadows`, `underlines`) instead of full `Primitive` records. It also writes each batch's records straight into the stream tails, one reservation and one command per batch, instead of zeroing a 56-word record and copying it. With `--cfg uirProfile` the pack phase of the dense frame went from 165 to 175 us to 86 to 93 us on LLVM and from 220 to 235 us to 145 to 175 us on Direct. Most of what remained was cache misses: the same pack takes about 30 us when repeated on a warm scene. A scene built only through `Scene.submit` keeps no per-kind lists and packs from the `Primitive` records with the same record writers; on that scene pack takes 155 to 160 us on LLVM and 245 to 250 us on Direct, about the same as before. The typed lists cost about 0.1 ms of `build` on LLVM, which is still well below the original Silk.

Commands:

```sh
cd graphics/ui_renderer/bench
silk run --backend=llvm -O3
silk run --backend=direct -O3
# Silk, from a modules checkout:
cd lib/graphics/modules/ui_renderer/bench && $ORIGINAL_SILK build --optimization speed --ignore-warnings
```

Three changes closed the gap. Plain layers that are only translated or faded are drawn straight into their parent's pass through the transform buffer, as the original Silk inlines them, instead of through a page of their own (this took layers-frame from 274 to 145 ms on LLVM). Bind groups are made once per kind, page and texture in a frame, and adjacent draws that share them are merged into one draw call, as the original Silk's draw batching does. Packing skips corner fitting for glyphs and underlines.

## Ported

The renderer draws quads, shadows, underlines, glyphs, images and A8 paths from per-kind instance buffers, with placements in a separate stream so scrolling rewrites one small buffer. Pages hold only the scene pixels their layers cover and come from a texture pool rounded to 64 pixels. Isolated layers that do not overlap share a page and a pass. Layer masks (rounded, inverse), opacity, the sixteen blend modes and four Porter-Duff group modes, color matrices, source and backdrop blur (halved through pooled textures, as the original Silk's blur pyramid), affine and perspective transforms, scroll groups drawn inline, compositor scrolls (`setScrolls`), layer overrides (`setLayerOverrides`), retained instances (`reuseInstances`), surfaces drawn from external views, text gamma and contrast correction, readable encoding, overlays and surface presentation are all in place. The upstream tests are ported in `fixtures/tests/main.silk`: every fixture in both formats, drawn and read back, gradient stops, kept instances, rescrolls with upload counts, overrides, offscreen transform layers, surfaces, text correction, and the format and readback helpers (`pickFormat`, `isBgra`, `readbackStride`, `readbackSize`, `copyOut`, `unpack`).

## Closed in the second pass

1. Any plain layer with an invertible affine transform (rotated, scaled, skewed) is drawn inline in its parent's pass, as the original Silk does. The `transformed` fixture is now the original Silk's: its third layer has a perspective matrix (`pushProjectiveLayer`).
2. Perspective layers keep a page and composite through the inverse 3x3 matrix, as the original Silk's `Mapping` does (`graphics/instances.silk` `inverseRows` and `mapping`, shared with the browser bridge). The `transformed` fixture passes at max 44 against the CPU reference (tolerance 48), on native and in Chromium.
3. Backdrop blur combined with a mask on one layer works: the layer is first cut to its mask, then composited over the blurred backdrop, natively and in the browser host. The `masks` and `effects` fixtures now use the original Silk's exact content (one layer with shadow, mask and backdrop blur; the original Silk's contrast, brightness and saturate color filter).
4. The Porter-Duff group modes (`PlusLighter`, `SourceIn`, `SourceOut`, `Xor`) are in `graphics.Blend` and the CPU reference, matching `blend.wgsl`, and the `nested` fixture is the original Silk's, including a clipped image. Image sprites now honor `clippedTo` on the GPU.
5. The original Silk's `copyOut` and `unpack` readback helpers are exported from `readback.silk` and used by the native tests.

## Not yet the same

1. `TextSettings.default()` is spelled `TextSettings.defaults()`, because `default` cannot be a function name in Silk.
2. Non-sRGB gradient interpolation gives the same pixels by another route: `graphics/scene_gradients.silk` expands each stop pair into sRGB stops, where the original Silk keeps the stops and an interpolation field and builds a ramp per pair. The output matches; the stop buffers are larger here for non-sRGB gradients.
3. Subpixel glyphs are handled as in the original Silk (atlas kinds monochrome, subpixel and polychrome, with subpixel and color tiles in RGBA textures). There is no separate subpixel correction step in the original Silk to port.
4. Dense encoding is about 1.15 times the original Silk on Direct and 0.9 times on LLVM (see above).

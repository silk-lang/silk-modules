# SilkUI tree browser comparison

This guest ports the [ui-tree-browser comparison](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/browser) and adapts its four [upstream fixtures](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/fixtures/src/fixtures.silk). It uses the real SilkUI tree and layout, Noto Sans shaping and rasterization, SVG icons, PNG decoding and retained UI scene. The inbox additionally dispatches a wheel event at (340, 112) and checks that the viewport moved 60.25 pixels. The two output images use the same scene and texture data. A [shared WebGPU bridge](../../graphics/ui_renderer/browser/README.md) runs the native renderer's WGSL in the browser.

| RGBA8 index | BGRA8 index | Tree | Width × height |
|---|---|---|---|
| 0 | 4 | Cards, chart, SVG icons, gradient, photo and clipped text | 360 × 470 |
| 1 | 5 | Sign-in form with a dashed rounded border and focused field | 360 × 440 |
| 2 | 6 | Toolbar, inbox and nested scroll port | 360 × 440 |
| 3 | 7 | Selected text, multiline input, placeholder and read-only appearance | 360 × 300 |

## Verification

Run the following from the repository root with Silk, Playwright and system Chromium available. Set `WASM_LD` for LLVM if wasm-ld is not on the path.

```sh
for b in direct llvm; do
  silk run --target ui-browser-layout-tests --backend="$b" -O3 --cfg allocChecks
  sh graphics/ui_renderer/browser/build.sh tree "$b"
  node silkui/browser/tests.mjs "build/wasm/$b/ui_tree.wasm"
  node graphics/ui_renderer/browser/test.cjs "build/wasm/$b/ui_tree.wasm" 8
done
```

[The test page](test-page.html) also provides the upstream `window.runTrees(indices, timeout)` entry point when the repository root is served over localhost. Append `?backend=llvm` to select the LLVM guest. Each result includes the index, dimensions and tightly packed RGBA8 arrays from the CPU and GPU.

The [fixture builder](fixtures.silk) uses block and flex styles for all four trees. The [painter](scene.silk) measures intrinsic text widths with Noto Sans, resolves the available space and reflows constrained paragraphs. The same paragraphs drive painting. The highlighted phrase wraps with its body text, with padding and rounded corners at the two ends. This case supports a single left-to-right decoration. The browser guest uses a preset selection and wheel event. The [native demo](../demo/) handles interactive editing.

[Layout tests](layout_tests.silk) resize each retained tree, check a narrow and wide card body, replace text and remove and reuse an inbox row. The [editing tests](editing_tests.silk) use glyph coordinates from the same bundled fonts to exercise selection, wrapped-line movement, clipboard requests, composition, graphemes, grouped undo, caret blink timing and horizontal scrolling. They compare every CPU pixel of an edited frame with a freshly constructed tree, then verify that cancelling a composition restores the previous pixels. The browser snapshots keep the original viewport dimensions for comparison.

The Node test checks the guest request lifecycle and byte-exact unpadding of synthetic readbacks for both channel orders. All eight browser fixtures passed on both direct and LLVM Wasm builds in Chromium with SwiftShader.

The initial snapshot also serializes the live tree, style metadata, focused selection and each measured line rectangle. The text must match the upstream description byte for byte.

The [strict comparison](../TASKS.md) runs with `silk task ui goldens both`. It calls `golden_start` to capture the initial frames before the inbox wheel event. All four CPU images match the original Silk RGBA bytes exactly on both backends. The test fails if any pixel changes. The sibling `../modules` checkout provides the reference images.

The painter snaps decoration edges independently of glyph placements, keeps fractional scroll clips and uses the [analytic vector rasterizer](../../vector_coverage) for monochrome glyphs, icon masks and canvas paths. Checks against the GPU use separate tolerances because the shaders approximate corner and stroke coverage.

## Texture reuse and benchmark

[The fixture painter](scene.silk) packs a glyph once per raster index, including its typeface, size and fractional phase. It skips clipped glyphs. [The Node 24 benchmark](bench.mjs) measures four scene builds, CPU draws and command transfers per sample, excluding browser GPU work. It discards two warmups and reports the median of eleven samples. Pass several guests to alternate their order and require byte-identical CPU images.

```sh
node silkui/browser/bench.mjs build/wasm/direct/ui_tree.wasm build/wasm/llvm/ui_tree.wasm
```

Before the layout updates, on this shared Linux host, the previous Silk implementation generated 447,488 texture bytes for the four fixtures. The revised implementation generated 326,656, a 27% reduction. Both backends produced identical CPU images before and after the change. Two paired runs pinned to one core gave these median per-thread CPU times in milliseconds.

| Backend | Before | With reuse |
|---|---|---|
| Direct | 137.94, 131.08 | 137.07, 132.79 |
| LLVM | 149.97, 140.44 | 151.01, 139.84 |

Wall-clock results varied with contention. An unpinned LLVM run took 140.98 ms before and 152.86 ms after, a larger variation than the pinned pairs. The timings do not establish a speedup or performance parity with the original Silk.

For the switch from fixed positions to automatic layout, two pinned runs alternated the old and new Wasm guests and reversed their initial order between runs. After four warmups, the median per-thread CPU times over 31 samples were as follows. All four benchmark images, including the scrolled inbox, matched between versions. Both versions transferred 320,512 texture bytes per sample.

| Backend | Fixed positions (ms) | Automatic layout (ms) |
|---|---|---|
| Direct | 111.46, 109.84 | 108.46, 110.93 |
| LLVM | 119.89, 120.65 | 121.02, 120.11 |

The timing differences changed direction between runs. The browser guest now allocates 256 KiB for its glyph atlas, down from 1 MiB. The resizable native demo keeps the full 1 MiB.

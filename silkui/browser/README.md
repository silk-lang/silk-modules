# SilkUI tree browser comparison

This guest ports the [ui-tree-browser comparison](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/browser) and adapts its four [upstream fixtures](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/fixtures/src/fixtures.silk). It uses the real SilkUI tree and layout, Noto Sans shaping and rasterization, SVG icons, PNG decoding and retained UI scene. The inbox additionally dispatches a wheel event at (340, 112) and checks that the viewport moved 60.25 pixels. The two output images use the same scene and texture data. A [shared WebGPU bridge](../../graphics/ui_renderer/browser/README.md) runs the native renderer's WGSL in the browser.

| RGBA8 index | BGRA8 index | Tree | Width × height |
|---|---|---|---|
| 0 | 4 | Cards, chart, SVG icons, gradient, photo and clipped text | 360 × 470 |
| 1 | 5 | Sign-in form with a dashed rounded border and focused field | 360 × 440 |
| 2 | 6 | Toolbar, inbox and nested scroll port | 360 × 440 |
| 3 | 7 | Selected text, multiline input, placeholder and read-only appearance | 360 × 300 |

## Verification

Run the following from the repository root with Vel, Playwright and system Chromium available. Set `WASM_LD` for LLVM if wasm-ld is not on the path.

```sh
for b in direct llvm; do
  sh graphics/ui_renderer/browser/build.sh tree "$b"
  node silkui/browser/tests.mjs "build/wasm/$b/ui_tree.wasm"
  node graphics/ui_renderer/browser/test.cjs "build/wasm/$b/ui_tree.wasm" 8
done
```

[The test page](test-page.html) also provides the upstream `window.runTrees(indices, timeout)` entry point when the repository root is served over localhost. Append `?backend=llvm` to select the LLVM guest. Each result includes the index, dimensions and tightly packed RGBA8 arrays from the CPU and GPU.

The fixtures use explicit box sizes and positions from the Silk layout outputs, including the two highlighted lines and selection. Automatic CSS sizing of every box, exact chart rasterization and interactive editing behavior still differ from the Silk fixtures.

The Node test checks the guest request lifecycle and byte-exact unpadding of synthetic readbacks for both channel orders. All eight browser fixtures passed on both direct and LLVM Wasm builds in Chromium with SwiftShader. The card chart had eight channel values differing by more than eight levels per channel order, with a peak of 13 out of 255. The other scenes differed by at most one level.

The [optional strict comparison](../TASKS.md) runs with `vel task ui goldens`. It calls `golden_start` to capture the initial frames before the inbox wheel event, compares their CPU RGBA bytes with the original Silk PNGs and exits nonzero for any mismatch. Both backends gave the following results. Text antialiasing and fractional edges still differ.

| Fixture | Changed pixels | Mean absolute channel difference out of 255 |
|---|---:|---:|
| Cards | 14,268 | 0.2993 |
| Sign-in | 5,152 | 0.1120 |
| Inbox | 5,647 | 0.1470 |
| Editor | 3,990 | 0.1721 |

## Texture reuse and benchmark

[The fixture painter](scene.vel) packs a glyph once per raster index, including its typeface, size and fractional phase. It skips clipped glyphs. [The Node 24 benchmark](bench.mjs) measures four scene builds, CPU draws and command transfers per sample, excluding browser GPU work. It discards two warmups and reports the median of eleven samples. Pass several guests to alternate their order and require byte-identical CPU images.

```sh
node silkui/browser/bench.mjs build/wasm/direct/ui_tree.wasm build/wasm/llvm/ui_tree.wasm
```

Before the layout updates, on this shared Linux host, the previous Vel implementation generated 447,488 texture bytes for the four fixtures. The revised implementation generated 326,656, a 27% reduction. Both backends produced identical CPU images before and after the change. Two paired runs pinned to one core gave these median per-thread CPU times in milliseconds.

| Backend | Before | With reuse |
|---|---|---|
| Direct | 137.94, 131.08 | 137.07, 132.79 |
| LLVM | 149.97, 140.44 | 151.01, 139.84 |

Wall-clock results varied with contention. An unpinned LLVM run took 140.98 ms before and 152.86 ms after, a larger variation than the pinned pairs. The timings do not establish a speedup or performance parity with Silk.

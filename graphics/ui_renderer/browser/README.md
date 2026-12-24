# Browser WebGPU UI comparison

The browser guest uses [the native renderer's packing code](../../instances.silk), [its WGSL](../shaders) and the [CPU scene compositor](../../scene_cpu.silk). [The JavaScript bridge](host.mjs) supplies the browser's GPU adapter, device, shaders, command submission and asynchronous readback. The Silk guest exports `sample_start`, `sample_poll` and `sample_drop`. Startup publishes immutable copies of the packed streams, render commands, layer metadata, atlas pages and reference pixels. When the readback maps, the host calls poll with a borrowed input buffer. Silk strips 256-byte row padding, converts BGRA to RGBA when needed, and publishes output kind 1. Kind 0 holds dimensions and kind 2 holds CPU pixels.

## Running

Run from the repository root with Silk on the path, or set `SILK` to its absolute path. LLVM requires wasm-ld, selectable through `WASM_LD`. For Chromium tests, use an existing Playwright installation and set `CHROMIUM` if the executable is outside `/usr/bin/chromium`. The test harness provides the guest and shader sources from local files through Playwright routing.

```sh
sh graphics/ui_renderer/browser/build.sh tree direct
node graphics/ui_renderer/browser/test.cjs build/wasm/direct/ui_tree.wasm 8
```

Repeat with `llvm` in the build command and Wasm path. [The tree sample](../../../silkui/browser/) checks four adapted SilkUI trees in two device formats. The harness compares every channel using the native renderer's frame tolerance. A difference over 96, a share of more than 0.2% of channels differing by over 8 or a mean absolute difference over 0.25 fails the check.

## Embedding

Serve the modules, shader directory, shared `fonts/wasm/runtime.mjs` and compiled Wasm on a secure origin with WebGPU enabled. Use one runner per concurrent session. The runner reuses its adapter, device and pipelines. Each sample has an independent encoder and temporary textures and buffers. Release the runner when finished.

```js
import { makeRunner } from './host.mjs';

const runner = await makeRunner('/build/wasm/direct/ui_tree.wasm');
try {
  const { width, height, cpu, gpu } = await runner.run(0);
  console.log(width, height, cpu.length, gpu.length);
} finally {
  runner.close();
}
```

The host supports quads, shadows, glyphs, images, underlines, A8 paths, scroll placement, affine layers, masks, blending and filter passes. It uses full-size surfaces per layer and uploads all active streams for every sample. Reusing the device avoids recompiling pipelines across samples. Live canvas presentation, projective transforms, combined layer masking and backdrop blur, caching retained uploads and performance comparison with the original Silk browser runtime remain open.

## Renderer fixtures

The [fixture guest](../fixtures/mod.silk) builds 16 scenes in upstream order at
240 × 180 pixels. Indices 0 through 15 render to RGBA and 16 through 31
repeat the scenes in BGRA. Use the renderer checker for the upstream
per-scene tolerances.

```sh
sh graphics/ui_renderer/browser/build.sh renderer direct
node graphics/ui_renderer/browser/check.cjs build/wasm/direct/ui_renderer.wasm
sh graphics/ui_renderer/browser/build.sh renderer llvm
node graphics/ui_renderer/browser/check.cjs build/wasm/llvm/ui_renderer.wasm
```

The general ceiling is 48 on any channel, 0.6% of channels differing by
more than 8 and mean absolute difference 0.5. The 256-level glyph ramp
allows a peak of 1 and a mean of 0.1. Each test compares the Silk CPU
reference with a real browser WebGPU readback. This is a consistency
check within the port. It does not measure throughput or compare to
Silk-rendered reference images.

The fixtures include glyphs, checker images, vector icons, gradients,
shadows, borders, effects, scrolling, nested layers, masks and elliptical
corners. The guest uses a 4 × 4 coverage grid for vector icons and
precomputes color ramps using the CSS conversion library. Remaining
differences from the original Silk fixtures include substitute ramp spaces for HSL
and Display P3, affine tilt in place of perspective, alternate blend
modes in the nested strip and separate passes for masking and backdrop
blur. These differences affect the source scene on both rendering paths.

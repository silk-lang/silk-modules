# Render views, graphs and the native renderer

Add `render = { path = "../silk-modules/gfx_render" }` under `[dependencies]`. This package depends on [gfx_math](../gfx_math/), [gfx_gpu](../gfx_gpu/) and the [WebGPU bindings](../gpu/webgpu/). Views, handles and graphs need no GPU, and Dawn is only loaded when a device is created. [A consumer](../gfx/example/src/picking.silk) shares a view with [gfx_scene](../gfx_scene/) across a package boundary.

The [graph](graph.silk) validates dependencies and reuses scheduling storage. See [pass planning](../gfx/README.md#planning-render-passes) for its rules.

## Resources

`ResourceStore.make(alloc)` or `makeForEngine(alloc, id)` owns meshes and textures. Handles carry the store's engine ID and the device generation. Another store rejects them with `InvalidHandle`, and a recreated device rejects them with `StaleDeviceResource`. Destroying a foreign handle does nothing. The store creates unlit and PBR meshes (cube, sphere, plane, fullscreen quad, or your own vertices), RGBA8 and RGBA16F textures with mip chains, and render targets. `createMipLevelView` returns a view of one level.

`store.createPbrRoundedBoxMesh(gfx, width, height, depth, radius, segments)` creates a centered box with full, positive dimensions and planar UVs per face. The XY corner radius clamps to half the smaller of width and height. The Z bevel also clamps to half the depth, so a thin panel keeps its rounded outline. Nonpositive radii give sharp edges. Nonfinite inputs or nonpositive dimensions return `ValidationFailed`. Rounded edges use 2–64 segments per quarter turn, rounding odd counts up to an even count. Start with 8 for a large shell or 4 for small controls.

## Rendering a graph

Create a `GfxRenderer` with `make` or, where the host cannot block, `GfxRendererInit.start`, then `poll` until it reports true and `finish`. Call `executeGraph(gfx, store, &mut graph, views, ui)` each frame. Use `executeGraphWithSurface` when a pass writes the surface target, and `executeGraphWithPasses` to supply both a `UiEncodeContext` and a `GpuSceneEncodeContext`. Both wrap a `PassEncoder`, which records its own render passes into the open command encoder for its graph pass. Anything it keeps across frames must exist before the frame starts.

The renderer validates the graph, resolves imported, transient and surface targets, grows its pools of uniform buffers, instance buffers and transient textures, then records every pass in dependency order into one command buffer. Pool entries are reused by later frames. It implements every pass kind: unlit meshes, sprites, PBR metallic-roughness with up to eight lights, image-based lighting and a PCF shadow map, shadow depth, bloom, ACES-style and AgX tone mapping, FXAA, UI linearization and the two host encoders. `lastFrameStats` reports uploaded bytes, passes and draws.

## Verification

Run `silk test` from [tests](tests/main.silk) to check the rounded box geometry without a GPU. For the rendering gates, prepare Dawn with `sh gpu/prepare.sh` from the repository root. Set `VK_DRIVER_FILES` to select a Vulkan driver, such as SwiftShader or `/opt/lavapipe/lvp_icd.json`.

```sh
cd gfx_render/tests
silk run --backend=direct
silk run --backend=llvm -O3
```

They port gates 1, 3, 7, 10, 12, 13, 14 and 16 and the store isolation gate of `gfx/modules/tests` with the original assertions: shader layouts, the scene-free frame against its [golden image](tests/fixtures/scene_free_128x128.png) and upload budget, graph cycle and duplicate encoder rejection, device loss and generation invalidation, PBR with studio IBL and three light kinds, shadows, bloom, AgX and FXAA. Gate 16 draws its vector card with a small WGSL encoder, because the GPU vector renderer of the graphics package is not ported yet. A further check renders through the pollable device, renderer and readback and requires the same bytes as the blocking path.

## Performance

[The benchmark](bench/main.silk) renders 240 frames of 48 PBR spheres with three lights and studio IBL, followed by bloom, AgX and FXAA at 256 by 192. [The original Silk reference](bench/reference/main.silk) runs the same frames against the unmodified original Silk modules.

```sh
cd gfx_render/bench
python3 build-reference.py ../../../modules
silk build --backend=llvm -O3
VK_DRIVER_FILES=/opt/lavapipe/lvp_icd.json taskset -c 2,3 python3 compare.py
```

A six-run sample with release 687 on lavapipe, on a shared four-core VM under heavy load, gave these medians in milliseconds for all 240 frames. The thread row counts only the CPU time of the recording thread, which is where the two languages differ. The other row counts the whole process including the driver.

| Workload | Original Silk wall | Silk wall | Original Silk CPU | Silk CPU |
|---|---:|---:|---:|---:|
| Process | 9485 | 10200 | 11937 | 12003 |
| Recording thread | 9485 | 10200 | 186 | 190 |

The final frames differed by one level in 4 of 49,152 pixels. Elapsed times varied by more than the difference shown here between runs, so recheck on a quiet machine.

# gfx_engine

Use a path dependency on `gfx/engine`. The [example manifest](example/silk.toml) uses the name `engine`. This package depends on the parent graphics facade and the native WebGPU packages. It does not need the original Silk repository or a TypeScript runtime at build time.

## Frames

Create a `Frame` with `Frame.make()`. Native callers can populate up to `MAX_SCENE_MESHES` (296) entries with `setInstance`. SK3D v1 keeps `MAX_MESHES` (256) and its existing maximum packet size. A native scene above that limit cannot be reused by a retained packet. The larger native arrays reserve 40 additional instance records in CPU and GPU storage. Uploads still use only the active records.

Call `frame.decode(bytes,false)` for a complete SK3D v1 frame. The decoder reads little-endian bytes without alignment requirements. It checks all records before mutating the frame, so malformed updates leave the previous scene intact. The frame holds up to 256 primitive meshes and 24 point lights with optional visible spheres. Mesh order follows the wire format with sphere, box, plane, torus, cylinder and cone at indices 0 through 5. Text geometry uses wire kind 6 and a zero-based slot in 0 through 7. A missing slot returns `PacketError.TextSlot`.

Use `frame.decode(bytes,true)` for a camera and light update with zero mesh records. It preserves current meshes and replaces light markers. For manual edits, call `setInstance` to update the draw list input and the packed shader data together. Appending a mesh requires room and no active markers. Use `pickNdc(x,y)` with normalized coordinates or `pick(ray)` to return the closest mesh and world point. The primitive raycaster uses analytic spheres and local bounds for other shapes. It ignores light markers.

## Text and SVG geometry

Use `CanvasEngine.loadFont(bytes)` and `setText(slot,text,weight,depth,bevel)` before submitting packets that reference text. The returned metrics contain triangle count and local bounds. The engine retains the font bytes and eight independent meshes. Updating or clearing a slot repacks the mesh buffer, preserving the other slots. The CPU copies survive device target resize. Call `scene.setTextInstance(index,slot,item)` for manually placed text. Picking uses the local bounds.

Use `CanvasEngine.setMesh(slot,mesh)` to install prebuilt indexed PBR triangles into the same slots. The method checks the indices and finite positions, copies the geometry and publishes its local bounds. The caller retains ownership of the source mesh.

The [extrusion package](../extrude/lib.silk) also exposes `extrudePathToPbrMesh` for SVG path segments and `extrudeTextToPbrMesh` for shaped runs. They center the resulting geometry, orient Y up and generate indexed PBR vertices. Weight affects variable fonts. Curves are flattened with the original Silk's midpoint subdivision. The bevel follows the original Silk miter and inset bounds. Caps are ear clipped after bridging holes into their outer ring, as in the original Silk, with the same triangle count. For self-intersections and overlapping contours, use `extrudeFilledPath` with `.NonZero` or `.EvenOdd`. For an entire SVG display list, use the [SVG package](../svg).

For wrapped, bidirectional or variable-font text use `extrudeShapedTextToPbrMesh` with parsed font faces, then `CanvasEngine.setMesh`. [The extrusion package](../extrude/README.md) describes the coordinate scale and diagnostics.

## Rendering

Create a `CanvasEngine` with an allocator, Dawn library path, WebGPU backend, application surface ID, width, height and format preference. Update `engine.scene` and call `renderAndPresent()`. Borrow `engine.target.image()` until the next render or resize. Call `engine.resize(w,h)` between frames. The engine uploads one indexed mesh for all primitive LODs, retains GPU resources, and batches instances by geometry, projected error and material variant. Only visible indices, uniforms and packed instance data need uploading each frame. Presentation waits for the readback buffer.

For same-device compositing use `renderShared()` to submit without CPU readback. The returned texture and view are valid for the published frame until the next render or resize. Use `engine.current(token)` to check availability, `engine.device()` to record a subsequent GPU pass, or `engine.readbackShared(token)` to obtain pixels. Release temporary consumer resources before resizing or changing text or post-processing resources. The [example](example/main.silk) samples a published frame into a second color target.

The physical shader supports unlit colors, alpha cutoff, emissive materials, direct GGX lighting, clearcoat, Charlie sheen, absorption, nonuniform transforms and point lights. `FLAG_CLUSTERED` enables point lights in SK3D packets. Above 16 active lights the [cluster builder](clusters.silk) projects each light sphere into 8 by 4 screen tiles and eight logarithmic depth slices. Each cluster uses a 32-bit mask in the visible-index buffer. All 24 lights fit without truncation. The shader visits lights in input order. Smaller scenes skip the mask upload. Sun shadows use three independently culled 512-pixel depth targets with texel-snapped transforms and five-tap PCF. The optional HDR pass uses RGBA16F and applies AgX with the upstream coefficients. In this compact profile, bloom, ambient occlusion, depth of field and edge smoothing use small screen-space filters. The studio profile below uses the full original Silk pass chain.

For pixel layers, `LayerSpec.transparency` fades the sampled image from its original alpha at zero to invisible at one. Set `singleSided` to discard back faces. Both options update uniforms without recompiling the shader or re-uploading pixels.

`FLAG_ORB_ENABLED` draws a prism sphere at `scene.prismOrb` using the built-in scene graph. A retained packet can change the transform without a pipeline rebuild. For a different palette, pass `gfx.ShaderGraphSpec.defaults(mood)` with a mood from 0 to 3 to `engine.updateShaderGraphSync(&params, "")`. Use `ShaderGraphSpec.scene()` to restore the initial settings. For a custom shader pass WGSL with the shader graph vertex and uniform layout as the second argument. Sources are limited to 32 KiB. Invalid parameters or compilation errors leave the last valid graph active. Loom's explicit prism layers supply their own graph.

Use `startShaderGraph(&params, source)` to submit the replacement pipeline asynchronously. Keep drawing with the previous graph while `pollShaderGraph(id)` returns `Pending`. A `Ready` result installs the compiled graph and retains it across compatible resizes. A newer submission or synchronous update supersedes an unfinished request. Polling a superseded or consumed ID returns `InactiveOrStale`. Compilation errors leave the last valid graph active. Rebuild the Dawn bridge when upgrading to the asynchronous API.

`pollDeviceLost()` processes WebGPU events and reports a device loss. `isDeviceLost()` reports a loss that was already seen, and `deviceLostReason()` gives the WebGPU reason code. After a loss, `renderAndPresent`, `renderShared` and `readbackShared` return `DeviceLost`. Every handle of the engine is then invalid. Create a new engine; [Loom 3D](../loom/README.md) does this and restores fonts.

## Studio profile

The studio profile renders through the original Silk frame pipeline of `scene_pipeline/frame_pipeline.silk`. It is the default, because the original Silk's engine has no other path. `setProfile(.Compact)` selects the compact forward shader, which writes unlit colors exactly and leaves the clear color visible where nothing is drawn. The studio profile paints the sky dome there and tone maps world planes with the scene, as the original Silk does. Switch profiles between frames. The sized resources of the other profile are released. The same `scene` packet drives both profiles.

The studio profile uses the instanced physical renderer. Material variants compile on first use. Clustered light culling runs above 16 lights, and there is a three-tile shadow atlas. Each mood has an image-based lighting environment cube and a sky dome. GTAO, depth of field, quarter-resolution bloom, SMAA and AgX or ACES tone mapping are available. The WGSL is generated byte for byte from the original Silk shaders by [tools/gen_wgsl.py](tools/gen_wgsl.py). A frame without effects or shadows, and with at most eight lights, is tone mapped in the material shader and written directly to the target, as in the original Silk. `engine.studio.settings` holds the original Silk constants for ambient and environment strength, cascades, GTAO and focus. As in the original Silk, the packed materials upload only when a word changed or the number of drawn instances moved. `engine.studio.renderer.materialUploads` counts the uploads. Call `markMaterialsDirty()` after writing material storage by other means.

Fill these vectors on `engine.studio` before rendering:

* `sparseDraws`: custom meshes as `SparseMeshDraw` (`sparse.silk`). Each has its own model matrix and physical material, an optional albedo view with straight or premultiplied alpha, and an alpha cutoff that also cuts the shadow. Transparent draws sort back to front. Up to `MAX_SPARSE_DRAWS` (128).
* `planeDraws`: UI or SVG images placed in the world as `SurfacePlaneDraw` (`planes.silk`). `LinearMipPreparer` converts each image into a linear half-float mip chain. The planes are depth tested into the HDR image before tone mapping. `raycastPlanes(origin,dir,planes)` maps a pointer ray to plane pixel coordinates. Up to `MAX_WORLD_PLANES` (64).
* `overlays`: premultiplied RGBA8 views composited in order over the finished frame (`overlay.silk`).

The original Silk creates views and bind groups for these on every frame. Here they are created once per image or texture and kept.

## Advanced passes

These are standalone renderers from `gfx/modules/advanced` that the studio profile does not need:

* `PhysicalRenderer` (`physical.silk`) draws `PhysicalDraw` meshes with clearcoat, sheen, transmission, clustered lights and a three-cascade soft shadow map into RGBA16Float and Depth32Float targets.
* `AdvancedPostFx` (`postfx.silk`) runs GTAO, bokeh depth of field and two-pass SMAA on those targets with the original Silk kernels.
* `BatchedMeshBuilder` and `BatchedIndirectRenderer` (`batched.silk`) merge sub-meshes into one buffer, cull them in a compute pass and draw them with `drawIndexedIndirect`. `readbackIndirectResults` returns the visible sub-meshes.
* `uploadKtx2Texture` and `uploadExrHdrTexture` (`textures_io.silk`) upload decoded KTX2 mip chains and OpenEXR images as RGBA16Float.

## Transform composition

A host that stores position, Euler rotation and scale can write `TRS_FLOATS` (12) floats per instance and call `composeFromTransforms(transforms, models, count)`. This builds column-major model matrices with rotation in Y, X, Z order. Mode `MODE_COMPOSE` recomposes every call. `MODE_MATRIX` leaves the host's matrix alone. `MODE_COMPOSE_ONCE` composes once, then switches to `MODE_MATRIX`. The sine and cosine use the original Silk polynomials, so the matrices match the original Silk bit for bit.

## Performance

The [studio frame benchmark](bench/frame/README.md) renders the same scene with the original Silk's `Engine.render` and with the studio profile. On lavapipe both use the same process CPU time, and the final frames differ in 127 of 64,000 pixels. The [picking benchmark](bench/README.md) covers the CPU ray queries.

## Verification

Run the [GPU preparation script](../../gpu/README.md) from the root, then run the example from its directory. Set `VK_DRIVER_FILES` if selecting a particular Vulkan implementation.

```sh
sh gpu/prepare.sh
cd gfx/engine/example
silk run --backend=direct
silk run --backend=llvm -O3
```

With the native dependencies prepared, `SILK_GFX_CPU_ONLY=1 silk run` runs the packet and picking checks without opening a device.

The 752-byte [fixture](example/frame.bin) comes from the original TypeScript packet writers. To regenerate it, place the upstream `modules` repository beside this checkout and run `node fixture.mjs` from the example using Node 24. Tests include every truncation of the fixture, unaligned reads, invalid fields, full-capacity packets, retained updates, nearest-hit picking and light markers. Rendering tests cover prism transforms, shader replacement, rejection of malformed WGSL and retained pipeline counts. They check exact unlit colors on both RGBA and BGRA canvases, check the lit red channel, exercise alpha cutoff and culling, and verify stable resource counts, odd-width row padding, compositing alpha, resize and node replacement.

The example also runs the original Silk gates ported from `gfx/modules/tests/src`, with the original sample rectangles and thresholds. From `m4_fixtures.silk` it runs gates 20 and 21 (physical materials, clustered lights, cascaded shadows, GTAO, depth of field and SMAA). It also runs the batched culling, KTX2 and OpenEXR parts of gate 22. Further checks cover gate 4 of M2 (sparse meshes), gate 4 of M1 (world planes and the plane ray test), the overlay part of M0 gate 3, the studio profile's light list, clustered and direct paths, device loss and transform composition. The transform check compares a hash with an original Silk build of `transform_compose.silk`.

## Picking

`canonicalizeCamera(&camera,width,height)` checks a `Camera` against a viewport in the original Silk's order and returns a `CanonicalCamera` with the view projection and its inverse, or the first `CameraError`. `screenRay(&cam,x,y)` gives the world ray through normalized device coordinates. `Camera.perspective` uses Y up, near 0.1 and far 80 as in the original Silk. The example runs gfx-api Gate G with these.

`raycastGeometry(&ray, &model, kind)` and `raycastLocalBounds(&ray, &model, bounds)` return the nearest nonnegative distance parameter and its world-space point. Use a normalized world ray for distance in world units. The transformed direction retains its length so a nonuniform scale preserves that parameter.

For a row of parallel rays against a sphere, pass the first ray, world-space spacing vector, transform and a mutable slice of `RowHit` to `raycastSphereRow`. The output length determines the number of rays. Only the returned prefix contains hits, ordered by column. A singular transform produces no hits. [The benchmark](bench/) compares scalar and row queries with the original Silk workload.

## Custom meshes and albedo textures

`createCustomMesh`, `createAlbedoTexture`, `updateAlbedoTexture` and
`setSparseDraws` match the original Silk's sparse PBR draws. The engine owns CPU copies of
each mesh and RGBA8 texture and keeps the GPU copies just above the canvas
target, so text, layer and post changes keep them. A resize or a pipeline
rebuild drops the GPU copies and the next frame uploads them again. A same-size
texture update writes in place. Destroying a mesh or texture removes the draws
that use it, and stale handles return `InvalidHandle`. `example/custom_tests.silk`
covers these cases.

# gfx_engine

Use a path dependency on `gfx/engine`. The [example manifest](example/vel.toml) uses the name `engine`. This package depends on the parent graphics facade and the native WebGPU packages. It does not need the Silk repository or a TypeScript runtime at build time.

## Frames

Create a `Frame` with `Frame.make()`. Native callers can populate up to `MAX_SCENE_MESHES` (296) entries with `setInstance`. SK3D v1 keeps `MAX_MESHES` (256) and its existing maximum packet size. A native scene above that limit cannot be reused by a retained packet. The larger native arrays reserve 40 additional instance records in CPU and GPU storage. Uploads still use only the active records.

Call `frame.decode(bytes,false)` for a complete SK3D v1 frame. The decoder reads little-endian bytes without alignment requirements. It checks all records before mutating the frame, so malformed updates leave the previous scene intact. The frame holds up to 256 primitive meshes and 24 point lights with optional visible spheres. Mesh order follows the wire format with sphere, box, plane, torus, cylinder and cone at indices 0 through 5. Text geometry uses wire kind 6 and a zero-based slot in 0 through 7. A missing slot returns `PacketError.TextSlot`.

Use `frame.decode(bytes,true)` for a camera and light update with zero mesh records. It preserves current meshes and replaces light markers. For manual edits, call `setInstance` to update the draw list input and the packed shader data together. Appending a mesh requires room and no active markers. Use `pickNdc(x,y)` with normalized coordinates or `pick(ray)` to return the closest mesh and world point. The primitive raycaster uses analytic spheres and local bounds for other shapes. It ignores light markers.

## Text and SVG geometry

Use `CanvasEngine.loadFont(bytes)` and `setText(slot,text,weight,depth,bevel)` before submitting packets that reference text. The returned metrics contain triangle count and local bounds. The engine retains the font bytes and eight independent meshes. Updating or clearing a slot repacks the mesh buffer, preserving the other slots. The CPU copies survive device target resize. Call `scene.setTextInstance(index,slot,item)` for manually placed text. Picking uses the local bounds.

Use `CanvasEngine.setMesh(slot,mesh)` to install prebuilt indexed PBR triangles into the same slots. The method checks the indices and finite positions, copies the geometry and publishes its local bounds. The caller retains ownership of the source mesh.

The [extrusion package](../extrude/lib.vel) also exposes `extrudePathToPbrMesh` for SVG path segments and `extrudeTextToPbrMesh` for shaped runs. They center the resulting geometry, orient Y up and generate indexed PBR vertices. Weight affects variable fonts. Curves are flattened with the SVG tessellator. The bevel follows the Silk miter and inset bounds. Caps are triangulated in horizontal strips across simple nested contours. This preserves holes with a different triangle count from the Silk ear clipping implementation. For self-intersections and overlapping contours, use `extrudeFilledPath` with `.NonZero` or `.EvenOdd`. For an entire SVG display list, use the [SVG package](../svg).

For wrapped, bidirectional or variable-font text use `extrudeShapedTextToPbrMesh` with parsed font faces, then `CanvasEngine.setMesh`. [The extrusion package](../extrude/README.md) describes the coordinate scale and diagnostics.

## Rendering

Create a `CanvasEngine` with an allocator, Dawn library path, WebGPU backend, application surface ID, width, height and format preference. Update `engine.scene` and call `renderAndPresent()`. Borrow `engine.target.image()` until the next render or resize. Call `engine.resize(w,h)` between frames. The engine uploads one indexed mesh for all primitive LODs, retains GPU resources, and batches instances by geometry, projected error and material variant. Only visible indices, uniforms and packed instance data need uploading each frame. Presentation waits for the readback buffer.

For same-device compositing use `renderShared()` to submit without CPU readback. The returned texture and view are valid for the published frame until the next render or resize. Use `engine.current(token)` to check availability, `engine.device()` to record a subsequent GPU pass, or `engine.readbackShared(token)` to obtain pixels. Release temporary consumer resources before resizing or changing text or post-processing resources. The [example](example/main.vel) samples a published frame into a second color target.

The physical shader supports unlit colors, alpha cutoff, emissive materials, direct GGX lighting, clearcoat, Charlie sheen, absorption, nonuniform transforms and point lights. `FLAG_CLUSTERED` enables point lights in SK3D packets. Above 16 active lights the [cluster builder](clusters.vel) projects each light sphere into 8 by 4 screen tiles and eight logarithmic depth slices. Each cluster uses a 32-bit mask in the visible-index buffer. All 24 lights fit without truncation. The shader visits lights in input order. Smaller scenes skip the mask upload. Sun shadows use three independently culled 512-pixel depth targets with texel-snapped transforms and five-tap PCF. The optional HDR pass uses RGBA16F and applies AgX with the upstream coefficients. Bloom, ambient occlusion, depth of field and edge smoothing use compact screen-space filters. Their output differs from the full Silk pass chain.

For pixel layers, `LayerSpec.transparency` fades the sampled image from its original alpha at zero to invisible at one. Set `singleSided` to discard back faces. Both options update uniforms without recompiling the shader or re-uploading pixels.

`FLAG_ORB_ENABLED` draws a prism sphere at `scene.prismOrb` using the built-in scene graph. A retained packet can change the transform without a pipeline rebuild. For a different palette, pass `gfx.ShaderGraphSpec.defaults(mood)` with a mood from 0 to 3 to `engine.updateShaderGraphSync(&params, "")`. Use `ShaderGraphSpec.scene()` to restore the initial settings. For a custom shader pass WGSL with the shader graph vertex and uniform layout as the second argument. Sources are limited to 32 KiB. Invalid parameters or compilation errors leave the last valid graph active. Loom's explicit prism layers supply their own graph.

Use `startShaderGraph(&params, source)` to submit the replacement pipeline asynchronously. Keep drawing with the previous graph while `pollShaderGraph(id)` returns `Pending`. A `Ready` result installs the compiled graph and retains it across compatible resizes. A newer submission or synchronous update supersedes an unfinished request. Polling a superseded or consumed ID returns `InactiveOrStale`. Compilation errors leave the last valid graph active. Rebuild the Dawn bridge when upgrading to the asynchronous API.

Remaining work includes environment maps and full refraction, exact post-processing kernels, browser bindings and device-loss recovery. Full-renderer performance parity remains unverified. See the [benchmark](bench/README.md) for reproducible comparisons.

## Verification

Run the [GPU preparation script](../../gpu/README.md) from the root, then run the example from its directory. Set `VK_DRIVER_FILES` if selecting a particular Vulkan implementation.

```sh
sh gpu/prepare.sh
cd gfx/engine/example
vel run --backend=direct
vel run --backend=llvm -O3
```

With the native dependencies prepared, `VEL_GFX_CPU_ONLY=1 vel run` runs the packet and picking checks without opening a device.

The 752-byte [fixture](example/frame.bin) comes from the original TypeScript packet writers. To regenerate it, place the upstream `modules` repository beside this checkout and run `node fixture.mjs` from the example using Node 24. Tests include every truncation of the fixture, unaligned reads, invalid fields, full-capacity packets, retained updates, nearest-hit picking and light markers. Rendering tests cover prism transforms, shader replacement, rejection of malformed WGSL and retained pipeline counts. They check exact unlit colors on both RGBA and BGRA canvases, check the lit red channel, exercise alpha cutoff and culling, and verify stable resource counts, odd-width row padding, compositing alpha, resize and node replacement.

## Picking

`raycastGeometry(&ray, &model, kind)` and `raycastLocalBounds(&ray, &model, bounds)` return the nearest nonnegative distance parameter and its world-space point. Use a normalized world ray for distance in world units. The transformed direction retains its length so a nonuniform scale preserves that parameter.

For a row of parallel rays against a sphere, pass the first ray, world-space spacing vector, transform and a mutable slice of `RowHit` to `raycastSphereRow`. The output length determines the number of rays. Only the returned prefix contains hits, ordered by column. A singular transform produces no hits. [The benchmark](bench/) compares scalar and row queries with the original Silk workload.

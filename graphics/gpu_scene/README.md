# GPU scenes

This package implements the sparse scene recorder, WebGPU scene renderer and image filter passes from `lib/graphics/modules/gpu_scene`. Import it as a path dependency named `gpu_scene`. [The test package](tests/silk.toml) shows the related imports.

## Recording and drawing

* Create a `Scene` and a matching `Coverage` with `make(allocator,width,height)`. Reuse their allocations with `clear()`. Rasterization belongs to the caller. Supply a rectangle, rows of 8-bit alpha, a dense alpha buffer, or four-row strips with the top row in the low byte. `rect` and `setAlpha` replace coverage. `appendRow` trims transparent margins and combines matching spans.
* `fill` takes straight `0xRRGGBBAA`. `fillImage` takes premultiplied pixels in the same word order. `ImagePattern.make` defaults to nearest sampling with clamped edges. Set `sampling` to 1 for bilinear sampling or `extend` to 1 for repeat. Each fill copies the required paint and coverage into the scene.
* `Gradient.make()` starts with an identity inverse. Set `geometry` to `[x0,y0,r0,x1,y1,r1]`, including both radii for radial gradients. Set `spread` to 0 for pad, 1 for reflect or 2 for repeat. Set `premultiplied` and `linearRgb` before calling `setStops` with straight colors. Skip the fill if the method returns false. Both paints use the device-to-paint inverse in order `[xx,yx,xy,yy,dx,dy,wx,wy,ww]`. Non-affine transforms use normalized 19-word records. `Gradient.projective` forces this representation for an affine homography.
* `fillCoverage`, `fillVectorGradient` and `fillVectorImage` record the strip coverage of `graphics.Rasterizer` with a straight color, a `graphics.Gradient` or a `graphics.ImagePattern`, as the original Silk recorder does. An unpaintable paint records nothing. A projective inverse outside the f32 shader contract fails before anything is appended.
* `pushLayer` starts an isolated group. `popMask` retains an alpha or luminance mask, optionally intersecting an earlier mask. `popLayer` composites with a blend mode, byte opacity and mask ID or `NO_MASK`. Close every group before rendering. `Scene.fromPacked` accepts little-endian recordings from the original Silk and validates ranges and the layer command stream.
* `SceneRenderer.make(allocator,device)` creates persistent pipelines. `render(device,scene,targetView,background)` submits one frame to a matching single-sample RGBA8Unorm view. Use `encode` instead to add passes between `device.begin()` and `device.submit()`. Each renderer may encode one scene per submission because of queue writes to shared buffers.
* Pass `requiredFeatures(adapterHasStrictMath)` when opening the device. The scene shader then compiles with Dawn's strict math where the adapter offers it, which Metal needs for exact image sampling.
* `FilterRenderer` records passes into an active encoder. Use distinct `FilterImage` inputs and outputs, plus scratch images for multi-pass operations. The 16 shader operations include compositing, blending, SVG color and spatial filters, turbulence, lighting and sRGB conversion. Call `reset()` after submission to reuse uniforms and lookup tables. `gaussianBlurPlanned`, `displacementMapTable` and `turbulenceWithNoise` take the plan, table and noise of the CPU filter, and `FilterImage.writePixmap` uploads a `graphics.Pixmap`.
* The device owns GPU allocations, including old buffers after growth. Keep it alive while using handles. For bounded resource lifetimes, take a device mark before creating a renderer and its associated textures and reset to that mark when the whole set is retired. Reuse renderers across frames of the same size.

## Validation

From the repository root on x86-64 Linux, prepare the pinned Dawn library and select a Vulkan driver as described in [Native WebGPU](../../gpu/README.md).

```sh
sh gpu/prepare.sh
cd graphics/gpu_scene/tests
silk run --backend=direct
silk run --backend=llvm -O3
```

The test executable makes 100 comparisons of all 49,152 channels of a frame. 79 use the original Silk CPU output with the original per-case tolerances: seven scenes, a second layer render and 71 filter results. Seven rebuild the recordings through the Silk recorder. Seven build the upstream scenes from Silk paths, strokes and strip coverage, compare the GPU with the Silk CPU fill, and require the CPU pixels and scene streams to equal the original Silk's. Seven repeat filters through the entry points shared with the CPU filter. Tests also check coverage packing, stop interpolation, malformed recordings, mask stack errors, draw counts and specific boundary pixels.

Both compiler backends have been exercised with SwiftShader and Lavapipe. This validates software Vulkan. The same comparisons also pass in Chromium on WebGPU with SwiftShader, built for wasm32 (`silk task graphics scene-browser both`). Metal results remain unverified. [The parity notes](PARITY.md) list the remaining differences from the original Silk and the timing comparison. `silk run --backend=llvm -O3 -- bench` in the test package prints the timings.

Run `python3 embed.py` from this package after changing WGSL. The checked-in shaders match the upstream sources. To regenerate `tests/reference.zlib`, run `python3 tests/reference.py /path/to/modules` with the matching original Silk toolchain on PATH or set `SILK` to the compiler path. The script builds a temporary original Silk package in the ignored test cache, using the original fixture builders and CPU routines. Test runs require neither the original Silk nor Python.

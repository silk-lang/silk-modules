# Native UI renderer

This package ports [graphics-ui-renderer](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/ui_renderer) to Vel and [native WebGPU](../../gpu). The shader sources come from upstream ui_renderer and gpu_scene. The extra adjustment shader applies color matrices and shadow tint. The glyph correction table follows Windows Terminal's DirectWrite implementation as adapted by Silk.

## Drawing

Create a Device and a UiRenderer for the destination format, passing the path of this package's shaders directory to UiRenderer.make. A renderer supports RGBA8Unorm or BGRA8Unorm. After allocating tiles, call GpuAtlas.sync and write their tightly packed A8 or premultiplied RGBA bytes with GpuAtlas.write. Keep the CPU atlas alive for generation checks. setSurface and removeSurface associate external same-device sampled views with surface IDs.

Finish the [retained scene](../ui_scene.vel), then use draw to submit a frame or encode between Device.begin and Device.submit to append a frame to an encoder. The destination is a texture view and the clear color is straight RRGGBBAA. Submit each frame before encoding another with the same renderer. Device owns all handles, so retain every resource until the end of its use. A Device.mark taken before setup and resetTo after teardown releases the renderer and all subsequently allocated resources. Recreate renderer resources when resizing frequently. Superseded storage and resized pages live until the device is reset.

For a configured WebGPU surface, call `drawSurface` with the surface handle, matching dimensions and clear color. The renderer prepares persistent buffers and reusable layer targets before acquiring the surface texture. It releases the frame and view handles after submission and presentation, including on error. Keep the surface configured until all submitted work completes. The [Loom examples](../../loom/examples/native/README.md) exercise X11 presentation, repeat-frame resource reuse and resize.

The renderer packs per-kind instance buffers in batch order. Each batch draws six vertices per instance. Dense A8 paths become four-row runs. Ellipses use a rounded quad. Scroll placements select the visible part of each group. Nonoverlapping isolated layers at the same nesting depth can share a page and a render pass. Affine maps, layer masks, source and backdrop blur, shadow, color matrices and the sixteen blend modes use offscreen passes as needed. Set text to TextSettings.none() to disable the default gamma 1.8 contrast 1.0 correction. FrameStats reports draw counts, pass counts, page count and instance/global upload bytes.

## Checking

On x86-64 Linux, from the repository root, use the [GPU setup](../../gpu/README.md) to prepare Dawn. The software Vulkan driver is optional on systems with a compatible adapter.

```sh
sh gpu/prepare.sh
cd graphics/ui_renderer/example
export VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json
vel run --backend=direct -O3
vel run --backend=llvm -O3
```

[The test and benchmark](example/main.vel) read back RGBA and BGRA images, normalize channel order and compare against Vel CPU rendering. The adapted fixtures exercise rounded borders, glyphs, tile uploads, shadows, linear and radial gradients, A8 paths, nested opacity and mask layers, fractional coverage, affine movement, scrolling, multiply, blur, color filtering, shared pages and surface views. The text ramp compares all 256 coverage levels to TextSettings.correct. The tolerances match Silk's fixtures. The 320-card workload follows the 1280 by 800 BGRA benchmark with 3,521 primitives. It reports mean nanoseconds after one warmup, with completion included in the total.

See the [browser comparison bridge](browser/README.md) for freestanding WebAssembly and WebGPU readbacks. Physical GPU timings, full upstream fixture coverage and comparisons against a Silk build remain open. The current implementation repacks retained scenes each frame, uses target-sized pages and per-encode filter scratch textures, and lacks projective transforms, non-sRGB interpolation, subpixel glyph correction and combined backdrop blur plus mask on the same layer.

Both optimized backends passed 24 readbacks each on Chromium SwiftShader. The maximum channel difference was 2 and no channel differed by more than 8. With both suites running concurrently, the dense workload averaged 4.44 s per completed frame on Direct and 3.71 s on LLVM. These software Vulkan timings include queue completion and contention. They do not establish parity with Silk.

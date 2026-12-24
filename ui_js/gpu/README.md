# JavaScript WebGPU service

This optional package ports the [Silk UI GPU command protocol](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/gpu) to Silk. [The window host](../window/) exposes the JS adapter only when given a Dawn library. Building and running the default tests requires neither a display nor a GPU driver.

## Validation

From this directory, run the offline suite.

```sh
silk run --target tests --backend=direct --cfg allocChecks -O3
silk run --target tests --backend=llvm --cfg allocChecks -O3
```

For native execution prepare [the pinned Dawn library](../../gpu/README.md) once. Run the following in this directory. The environment variable selects Chromium's software Vulkan driver where installed. Omit that line for the host Vulkan driver.

```sh
export VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json
silk run --target native --backend=direct --cfg allocChecks -O3
silk run --target native --backend=llvm --cfg allocChecks -O3
cd ../window
silk run --target gpu --backend=direct --cfg allocChecks -O3
silk run --target gpu --backend=llvm --cfg allocChecks -O3
SILK_GPU_LIBRARY=../../build/gpu/libsilk_dawn.so xvfb-run -a silk run --target window -O3 -- gpu.js
```

[The offline checks](main.silk) exercise field conversion, signed words, size sentinels, embedded zero bytes, invalid sizes, all truncation points in a frame and recovery at the next command. [Native checks](native_tests.silk) execute the existing compute WGSL and verify all 4,096 outputs. They check padded BGRA readback, consumed command buffers, error recovery, mapped writes, partial clearing, invalid WGSL diagnostics, unconfiguration and device reset. [The window test](../window/gpu_tests.silk) executes JavaScript and verifies the clear, draw and background pixels in a composited UI frame.

## Wire interface

Use `GpuService.open(allocator, libraryPath, backend)` on the device's owning thread. The service uses [Silk WebGPU](../../gpu/webgpu/) and opens a native device up front. It exposes one logical device at a time.

- [Reader and Writer](wire.silk) implement four-byte little-endian lengths, opcodes, words, floating-point fields, UTF-8 bytes and length-prefixed binary data. Use `begin(op)` and `finish()` to frame each command. A reader overrun sets `truncated()`. A malformed command cannot consume bytes from the next complete frame.
- [serve](service.silk) accepts a byte slice containing any number of commands. `replies()` and `updates()` refer to the current batch until the next serve or reset. Successful promises have status zero. Token zero identifies an unsolicited device event. The service preserves the token on command errors. Allocation failures propagate to the caller.
- [The encoder](encode.silk) saves command bytes until submission and records a batch in one native encoder. A command buffer is single-use. Keep all referenced resource IDs valid through submission. Drop removes the logical handle. Native resources remain under device ownership until reset or teardown.
- Call `present()` before painting. Each changed canvas is copied once to a reusable staging buffer with 256-byte row alignment and converted to premultiplied RGBA channel order for SilkUI. A second call without changes skips readback. `canvases()` borrows the resulting surfaces. Do not retain those slices across configuration changes. The upstream sentinel `0xffffffff` denotes an inactive surface.
- Call `reset()` between realms. This releases the command history, logical objects, canvas storage, validation scopes and native handles while keeping the underlying device.

## JavaScript

See [gpu.js](../window/gpu.js) for setup and a complete render pass. The host provides `navigator.gpu`, `GPUBufferUsage`, `GPUTextureUsage`, `GPUMapMode`, `GPUColorWrite` and `GPUShaderStage`. Use `createCanvas` from `@silkui/core` and `canvas.getContext("webgpu")`, or import `createCanvas` or `context` from `@silkui/gpu`. Transfers accept byte arrays, typed byte views and ArrayBuffers. Whole-buffer mappings return an ArrayBuffer that detaches on unmap. Pass a raw command byte array to `__ui.gpu` to receive replies directly. When `__ui.gpuReplies(count)` is installed, it can read each record with `__ui.gpuReply(index, field)` and `__ui.gpuReplyBytes(index, out)` during delivery. Run `python3 embed.py` after editing [webgpu.js](webgpu.js).

## Coverage and limits

The adapter supports a subset of WebGPU. The wire reader recognizes the upstream command numbers. Implemented operations include buffer creation, mapped reads and writes, queue uploads, 2D textures, default views and samplers, WGSL, automatically inferred bind groups, render and compute pipelines, render and compute passes, copies, buffer clearing, work completion, validation scopes and canvas updates.

Use one vertex stream, a single WGSL module for both graphics stages, triangle lists, one color attachment and bind group zero. The JS facade handles a smaller set of descriptors than the native wire reader and ignores some optional fields. It uses whole mapped ranges, default samplers, an array for features and simplified adapter metadata. Explicit layouts, optional feature negotiation, specialization constants, general blending and depth/stencil state, arbitrary texture subresources, buffer-to-texture copies, indirect compute dispatch and detailed compilation messages remain open. The JS runtime's promise and memory limits also apply.

This implementation runs synchronously on the host thread. It uses CPU readback for window compositing. A separate GPU worker, zero-copy texture sharing and incremental native resource reclamation remain open. Long-running workloads can grow retained memory. SwiftShader checks verify pixel and compute results. No performance comparison with the original Silk service has been made.

# gpu_webgpu

A native WebGPU package with a [path dependency](silk.toml) on [gpu_webgpu_sys](sys). The [preparation guide](../README.md) builds the pinned Dawn shared library. Import this package as `webgpu` and the low-level package as `webgpu_sys` for constants and descriptor types.

```silk
import webgpu { Device, GpuError, Pass, Draw }
import webgpu_sys as sys
import std.mem.allocator { AllocRef }

fn clear(a: AllocRef, library: str) -> Result<bool, GpuError> {
  var gpu = try Device.open(a,library,sys.WGPUBackendType_Vulkan)
  gpu.pushValidation()
  var image = try gpu.texture(64,64,sys.WGPUTextureFormat_RGBA8Unorm,1,
    sys.WGPUTextureUsage_RenderAttachment|sys.WGPUTextureUsage_CopySrc)
  var view = try gpu.textureView(image)
  var pass: Pass = { .color = view, .clear = { 0.25,0.5,0.75,1 } }
  var empty: [1]Draw = {}
  try gpu.begin()
  try gpu.render(pass,empty[..0])
  try gpu.submit()
  try gpu.popValidation()
  return gpu.finishWork()
}
```

## Adapter and device selection

`Device.open` and `Device.openConfigured` wait for the requested device. To do other work during selection, start a `DeviceRequest`. Adapter options include the backend, power preference, fallback requirement and feature level. The default level is Core.

```silk
var request = try DeviceRequest.start(a,library,{ .backendType=sys.WGPUBackendType_Vulkan })
try request.wait()
var features: [1]u32 = { sys.WGPUFeatureName_DepthClipControl }
var count: usize = request.hasFeature(features[0]) ? 1 : 0
try request.startDevice(features[..count],"")
try request.wait()
var gpu = try request.finish()
```

Replace each `wait()` with `poll()` in an event loop. A false result means the current phase is pending. When `state()` reaches `.AdapterReady`, inspect `adapterInfo()`, `adapterLimits()` and `adapterFeatures()` before calling `startDevice`. When the state reaches `.Ready`, acquire the device once with `finish()`. Dropping an outstanding request drains its callback before releasing host memory.

On a device, `hasFeature` checks the adapter and `enabled` checks the negotiated feature set. Use `deviceAdapterInfo()`, `deviceFeatures()`, `instanceFeatures()`, `instanceLimits()` and `wgslLanguageFeatures()` to inspect the implementation. Each returned feature list or description owns its bytes and can outlive the driver. Keep the allocator alive through these snapshots. An absent adapter string is distinct from an empty string.

Use `Device.openWith` or `request.startDeviceWith` for `DeviceOptions`, including required limits, labels, features and the cache directory. Start with `WGPULimits.init()` to leave every unspecified limit at its default. If the driver rejects a requested limit, the asynchronous path drains the failed device's loss callback and returns to `.AdapterReady` for a retry.

Call `adapterCompatibilityLimits()` on a pending request once the adapter is ready, then pass `.compatibilityLimits=.Required(extra)` in `DeviceOptions` to request stage-specific storage limits. Initialize `extra` with `WGPUCompatibilityModeLimits.init()` and leave unspecified fields unchanged. The selected device exposes both `adapterCompatibilityLimits()` and `deviceCompatibilityLimits()`.

SPIR-V input is opt-in. Set `AdapterOptions.shaderSourceSpirV` at instance creation, then use `shaderSpirV(label,words)`. The driver must support `WGPUInstanceFeatureName_ShaderSourceSPIRV`. An ordinary device rejects SPIR-V input before calling Dawn.

## Resource lifetime

Use one host thread per device. Keep the allocator alive for the lifetime of the device. Handles refer to device-owned objects and can be copied freely. Capture `mark()` after allocating persistent resources and call `resetTo(mark)` to release newer references in reverse order. A released handle cannot name the next object in the same slot. A device releases remaining resources, queue, device, adapter, instance and shared library on drop. Never reuse handles on a later device.

WebGPU returns error objects for some invalid descriptors. Surround creation and recording with `pushValidation()` and `popValidation()` when checking new pipelines. On failure inspect `message()` before starting another request. For errors outside a scope, call `checkErrors()` after the queue completes. It processes events and consumes the first uncaptured error since the previous check. Device loss remains visible on subsequent checks. A callback records up to 2,048 diagnostic bytes. The device keeps callback storage alive until Dawn delivers loss during shutdown. Validation scope completion, mapped reads and explicit `finishWork()` synchronously wait for a single future. Submission is nonblocking. Use `discard()` to abandon an unfinished encoder after a recording error.

`setLabel`, `setQueueLabel` and `setResourceLabel` name objects for diagnostics. `duplicate(handle)` takes an independent native reference on the resource stack. `bufferInfo` and `textureInfo` report sizes, usage flags and other properties from the driver. To explicitly destroy a buffer or texture before releasing its references, call `destroyResource`. This affects all references to that object.

## Lifetime diagnostics

Rebuild the bridge with `sh gpu/prepare.sh` after updating it. Use `--cfg allocChecks` to enable `device.diagnostics()`. Keep a copy of the observer on the host thread to check `liveHandles()` and `failureCount()` even after dropping the device. Each registered resource, pending request or open encoder contributes one live reference, in addition to the instance, adapter, device and queue. Releasing the last owner should return the count to zero. A recorded uncaptured error or unexpected device loss increments the failure count. Scoped errors and normal destruction do not. In unchecked builds the observer has no state and both queries return zero.

`isLost()` processes pending events and reads the device loss status without consuming an unrelated uncaptured error. After loss, `deviceLostReason()` returns the WebGPU reason even if a later request overwrites the message buffer.

## Shader messages, error scopes and queue completion

Use `compilationInfo(shader)` to read the complete set of compiler messages. Iterate `messages()` for the WebGPU severity, source line and column, byte offset and source length. Call `text(index)` on the same report to read the message. The report owns the message bytes independently of the shader and the device. Unlike the 2,048-byte diagnostic from `message()`, compilation reports preserve the full text.

For asynchronous queries, use these methods on the device. Completion and cancellation both invalidate a token. A pending query can outlive a resource stack rollback.

| Start | Poll or wait | Consume | Cancel |
| --- | --- | --- | --- |
| `startCompilationInfo(shader)` | `pollCompilationInfo`, `waitCompilationInfo` | `finishCompilationInfo` | `releaseCompilationInfo` |
| `startWorkDone()` | `pollStatus`, `waitStatus` | `finishStatus` | `releaseStatus` |
| `startPopErrorScope()` | `pollStatus`, `waitStatus` | `finishStatus` | `releaseStatus` |

`pushErrorScope(filter)` and `popErrorScope()` also support out-of-memory and internal errors. A failed operation inside an error scope can still produce a successful compilation report containing individual shader errors.

For recovery tests, `simulateUnexpectedLossForTest(reason,message)` reports a nonzero loss reason through the native error mailbox. After `isLost()` or `checkErrors()`, `deviceLostReason()` reports the first reason. Errors and later test injections cannot replace it. The simulated event leaves the driver device alive. Device teardown still waits for the actual native loss callback before releasing callback storage.

## Rendering

Compile WGSL with `shader`, create a render or compute pipeline, and build bind group zero from buffer, sampler or texture-view bindings. Up to sixteen entries fit on the stack. Larger groups use a temporary array. The simple render path supports one vertex stream, 16/32-bit indices, direct and indirect draws, instancing, one color attachment, optional depth testing, and four-sample MSAA resolve. In a pass, omitted bindings preserve previous state. No per-draw storage allocation is required. The device supports one active encoder. Pass multiple draws to `render` between `begin` and `submit`.

For more control, pass `&ComputePipelineOptions` to `createComputePipeline` or `startComputePipelineWith`, or pass `&RenderPipelineOptions` to `createRenderPipeline` or `startRenderPipelineWith`. Give each stage its own shader handle, entry name and slice of key/value constants. Omit an entry name to select the only entry for that stage. Render pipelines accept multiple vertex and instance buffers and independent color targets. `ColorTarget.color(format)` enables all channels. To blend, set both `blend` and `blendEnabled`. Use the `init()` defaults on raw multisample, primitive and depth-stencil records when customizing them. The pipeline call consumes the descriptor immediately, including for async creation.

Use `beginRenderPassWith(&options)` to specify multiple color attachments, individual resolve targets and load/store operations, a depth and stencil attachment, queries and a draw limit. A color attachment clears and stores by default. Supply `.At(index)` for a 3D depth slice and `.AtMost(count)` for a draw limit. The `depth` handle provides the view for `depthStencil`. Leave raw view and extension pointers null. The [pipeline tests](tests/pipelines.silk) use a compute shader with nine override constants and check every pixel of two independently rendered attachments. Up to eight entries in each constant, buffer layout, target or attachment list fit on the stack.

The whole-texture transfer helpers use 8-bit RGBA or BGRA in native channel order. Queue writes are tightly packed. A texture-to-buffer copy rounds row pitch up to 256 bytes. Allocate at least `pitch * height` bytes in a MapRead and CopyDst buffer and use `readBuffer` after submitting. Buffer transfer sizes must be multiples of four and mapped offsets must be multiples of eight.

For mip levels, array layers, 3D origins or other formats, use `TextureRegion` and `BufferImage` with `writeTextureRegion`, `copyBufferToRegion`, `copyRegionToBuffer` and `copyTextureRegion`. Queue writes accept an explicit byte offset and unaligned row pitch. Encoder copies use a 256-byte pitch when a stride is required. Start with `WGPUTexelCopyBufferLayout.init()` to leave optional strides undefined. The driver validates block alignment, sizes and format compatibility. The [descriptor tests](tests/descriptors.silk) copy two R8 layers between different mip levels and verify padding around each row.

## Resource descriptors

`createBuffer(label,size,usage,true)` returns a buffer mapped for initialization. Use `writeMapped` and `unmap` before submitting work. `createTexture` accepts label, size, array depth, dimension, binding view dimension, mip levels, sample count and alternate view formats in `TextureOptions`. To change the channel mapping on a view, enable `WGPUFeatureName_TextureComponentSwizzle` during device creation and call `createSwizzledView(texture,label,view,components)`. Use `createTextureView` and `createSampler` with `WGPUTextureViewDescriptor.init()` and `WGPUSamplerDescriptor.init()` respectively. The label argument replaces the raw descriptor label. Raw chains are rejected by these entry points.

## Explicit layouts and command buffers

Use `bindGroupLayout(entries,label)` with a slice of `WGPUBindGroupLayoutEntry` records. Raw extension chains are rejected by this entry point. Combine layouts with `pipelineLayout(groups,immediateSize,label)`, then set `PipelineOptions.layout` or call `computePipelineWithLayout` or `startComputePipelineWithLayout`. To obtain a group's layout from a pipeline, call `getBindGroupLayout(pipeline,index)`.

`bindGroup` and `bindGroupRanges` accept an explicit group layout or a pipeline whose group zero layout should be inferred. `BindingRange` specifies byte offsets and sizes for buffers. A zero size or `WGPU_WHOLE_SIZE` selects the remaining bytes. Supply dynamic offsets to the pass encoder at binding time.

For external textures, pass a slice of `ExternalLayout` records to `bindGroupLayoutWithExternal(entries,external,label)`. Supply ordinary `BindingRange` records and separate external `Binding` records to `bindGroupWithExternal(layout,entries,external)`. Each external handle must originate from `adoptExternalTexture`, which takes ownership of a native WebGPU external texture reference. The tests cover real layout creation and rejection of an ordinary texture. Binding a host-provided video texture requires an external texture producer.

Use `submit()` to finish and submit the active command encoder directly. Use `finishCommands(label)` to retain the command buffer for a later call to `submitCommands`. Submit each command buffer at most once. The device owns all retained command buffers until the corresponding stack reset.

## Bundles and queries

`beginRenderBundle(options)` borrows the device for recording. Choose attachments compatible with the intended render passes and finish the encoder with `finish(label)`. A render pass can execute a slice of reusable bundles with `executeBundles`. Large lists use repeated batches of 16 native pointers on the stack. Dropping an unfinished encoder abandons it.

For occlusion, create a `querySet` and supply it to `beginRenderPassWithQueries`. Surround the draws with `beginOcclusionQuery(index)` and `endOcclusionQuery()`. For timestamps, enable `WGPUFeatureName_TimestampQuery` during device selection. Provide a timestamp query set and indices to `beginComputePassWithQueries` or `beginRenderPassWithQueries`. Use `WGPU_QUERY_SET_INDEX_UNDEFINED` to skip one endpoint. The pinned Dawn build restricts command-level `writeTimestamp` independently of the feature flag. The extension tests use the supported pass endpoints.

Call `resolveQuerySet` into a QueryResolve buffer with a 256-byte-aligned offset. Each result occupies eight bytes. The [command tests](tests/commands.silk) verify visible and empty occlusion queries, ordered pass timestamps when supported, the output of repeated render bundles and a padded `copyBufferToTexture` upload followed by readback.

## Native surfaces

For adapter selection on a specific window, call `DeviceRequest.startForSurface(a,path,adapterOptions,target)` in an unsafe block. `NativeSurface` accepts Xlib, Wayland, Win32 and Metal targets. After `finish()`, get the original handle from `device.compatibleSurface()`. This surface is the first retained resource. Save a mark before allocating frame resources and reset to that mark to keep the surface. Resetting to zero permanently invalidates the handle.

To create another surface on an existing device, use the unsafe `xlibSurface`, `waylandSurface`, `metalSurface` or `win32Surface` constructor with live platform objects. Keep the platform connection and the presentation target alive until the WebGPU device has dropped. For example, Vulkan can detach X11 shared-memory buffers during device shutdown, even after `unconfigureSurface` and release of the surface handle.

`surfaceCapabilities(surface)` returns a snapshot of supported formats, usage flags and presentation and alpha modes. Use `configureSurfaceWith` for explicit selection including view formats. `resizeSurface` preserves these settings and rejects zero extents without changing the saved configuration. `currentTexture` exposes the suboptimal presentation flag alongside the texture handle.

For automatic RGBA8 or BGRA8 selection, use `configureSurface`. Call it on creation and after resizing. Each frame, acquire the backbuffer, create a view, record, submit and present. Release that frame's handles before acquiring the next one. Unconfigure the surface and drop the device before closing the window and display. See [the executable example](../main.silk).

## Streaming commands and mapped buffers

For command streams, use `beginRenderPass(pass)` inside an encoder instead of prebuilding a draw list. The returned `RenderPassEncoder` exclusively borrows the device. Call `setPipeline`, `setBindGroup`, `setVertexBuffer`, `setIndexBuffer`, `setViewport` or `setScissorRect`, then `draw`, `drawIndexed` or `drawIndirect`. Leaving scope ends and releases the pass, including on early return. Submit the encoder after the pass scope ends. A `writer(buffer, offset, size)` validates a fixed CopyDst range once, accepts repeated writes of that exact length, and borrows the device until the writer leaves scope. Use `submitWrites()` for an empty queue submission. See [the benchmark](../bench/main.silk).

Use `mapAsync(buffer, mode, offset, size)` for a nonempty MapRead or MapWrite range. The returned `BufferMap` holds an exclusive device borrow while pending and while mapped. Poll with `poll()` or block with `wait()`. Once ready, use `read` or `write` with absolute offsets within that range. The wrapper checks transfer direction, alignment and bounds. Dropping the owner unmaps the buffer. Dropping an unfinished request cancels the map and drains its callback before returning the device borrow. `readBuffer` remains the synchronous convenience API.

A browser host must return to its event loop before a mapping resolves, so a borrowed `BufferMap` cannot span host turns. `startMapRead(buffer, offset, size)` returns a `MapRequest` token instead. Poll it with `pollMap` (or `waitMap` natively), then `finishMapRead(request, dst)` copies `dst.len` bytes from the start of the range and unmaps. `releaseMap` aborts a pending read. The buffer must stay alive until the request finishes or is released.

For other native window systems, `waylandSurface(display,surface)`,
`metalSurface(layer)` and `win32Surface(hwnd,instance)` accept borrowed
host handles. Keep these objects alive through device shutdown.
[The optional window demo](../../window/bridge/README.md) shows dispatch
based on the native surface kind. Xlib presentation uses Xvfb and SwiftShader
in the Linux tests. Wayland presentation uses Weston and Mesa lavapipe.
SwiftShader can call an unresolved inline protocol function when querying
Wayland surface support. The adapter reports `Incompatible` on Linux if
SwiftShader is selected for Wayland and the process cannot provide
`wl_display_get_registry`.

## Compute passes

Inside an active command encoder, call `beginComputePass()` to reuse a pipeline and bind groups across dispatches. Its exclusive borrow ends when the owned pass goes out of scope, including early returns. Set the pipeline and any bind groups, then call `dispatchWorkgroups(x,y,z)` or `dispatchWorkgroupsIndirect(buffer, offset)`. The latter requires a four-byte aligned offset and three consecutive u32 counts in a buffer with Indirect usage. For a single operation the existing `Device.dispatch` shortcut is still available.

Command encoders now expose `clearBuffer` for aligned CopyDst ranges. Command, render and compute encoders support debug groups, markers and labels. Balance each push with a pop. Both pass types support clearing a binding and setting aligned immediate data on pipelines configured for it. The [native sample](../main.silk) checks indirect offsets and buffer usage and reads back all four results. The [compute benchmark](../bench/compute/) compares shared passes with single dispatches.

## Pipeline compilation

Use `startRenderPipeline(shader, options)` or `startComputePipeline(shader, entry)` to compile while the device continues accepting work. Rebuild the Dawn bridge with `sh gpu/prepare.sh` from the repository root when upgrading. Each request owns a stable callback destination. The source shader can be released immediately after submission.

Call `pollPipeline(request)` to check completion without waiting, or `waitPipeline(request)` to block. Then call `finishPipeline(request)` to consume the result, including validation failures. The returned handle belongs to the resource stack. Use `message()` for compiler diagnostics. A request can instead supply multiple references with `acquirePipeline(request)` across resource resets. Release such a request with `releasePipeline(request)`. Releasing before completion invalidates the request immediately. The device drains abandoned callbacks on subsequent submissions and on teardown.

## WebAssembly host memory

The standalone [host allocator](host_memory.silk) accepts a durable Silk
allocator and returns aligned storage for WebGPU records or mapped bytes.
The trailing allocator record allows the guest to release the original
block from a pointer and its exact byte count. Release only after all
callbacks and JavaScript views are done with the payload. On failure,
`hostAllocate` returns the null pointer.

[The example exports](../host_tests.silk) use the same `webgpu_alloc` and
`webgpu_free` names as the original Silk host. In a guest application use your
own allocator in place of the test heap. Run `sh gpu/check_host.sh` from
the repository root with Silk, wasm-ld and Node on PATH. It tests both
wasm32 backends for alignment, independent payloads, zero-sized requests,
overflow, allocation failures and storage reuse.

## Device features and shared textures

Use `Device.openConfigured(a, library, backend, features, directory)` to
require an array of feature IDs and supply Dawn's cache directory. An
empty path disables the application cache. The native cache creates its
directory on demand, so give it a stable writable path. Use
`hasFeature(id)` for the adapter and `enabled(id)` for the device.
`strictShader(wgsl)` opts into strict math for one shader on a device
created with `shared.FEATURE_SHADER_COMPILATION_OPTIONS`.

For external memory, import a DMA-BUF, opaque file descriptor, DXGI
shared handle or IOSurface after requesting the appropriate feature.
These unsafe imports require the caller to supply live platform handles
and matching native metadata. The external API is resolved on first
use. Call `sharedProperties(memory)` to inspect format, usage and size,
then `sharedTexture(memory, label)` to get a normal texture handle.

Bracket queue access with `beginAccess` and `endAccess`. Pass
`initialized = false` for newly allocated contents. The returned
`AccessEnd` includes up to eight fences, their signal values and
optional Vulkan layouts. Keep these handles alive until the next device
imports them with `importFenceFrom` and calls `beginAccessAfter` with
matching slices of length `count`. Exported native handles are borrowed
from the producer. Release the resources through the usual device
stack once both sides have finished.

The [native tests](tests/main.silk) open two cached pipelines, exercise
feature negotiation and reject malformed sharing descriptors. On macOS
they instead request `shared.imageFeatures()` on two Metal devices and
check both rows of a 4×2 IOSurface after a producer-to-consumer transfer.
Run `silk run --target tests -O3` from `gpu/webgpu/tests` after preparing
the library. The Metal and Windows entry points have been cross-compiled
for arm64 and x86-64 respectively. Runtime coverage here uses software
Vulkan, which lacks positive external memory and strict shader support.

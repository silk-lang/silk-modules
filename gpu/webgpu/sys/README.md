# gpu_webgpu_sys

Generated from the original Silk WebGPU schema at webgpu-headers revision `a1dc77409bb2b8bd80540cbf4b8db219e123e909`. The raw API contains all 202 functions in that schema. The generated bridge checks 447 constant values and the size and member offsets of all 92 records against the pinned Dawn headers.

All 92 record types provide `init()` with the upstream defaults. For example, `WGPUTextureDescriptor.init()` supplies one mip level and one sample, and `WGPULimits.init()` leaves the limits unspecified. Callback modes default to `WGPUCallbackMode_WaitAnyOnly` as in the original Silk. The corresponding Dawn C macros leave those required fields at zero.

Use `compatible(&lib)` and `load(&lib,&mut api)` on the library produced by [prepare.sh](../../prepare.sh). Keep the library loaded until all objects and callbacks have completed. API handles and callback addresses are opaque raw pointers. The caller must enforce object types, pointer validity, lifetimes, reference counting, callback ABI and threading rules. C arguments passed by value as records are exposed by pointer via thin generated wrappers. Future results are returned as their numeric IDs. Silk field names `kind` and `shaderModule` correspond to C fields `type` and `module`.

[callbacks.c](callbacks.c) provides five native request callbacks and a mutex-protected mailbox for uncaptured errors and device loss. [abi.c](abi.c) contains the generated wrappers and layout data. The generator reads the record layout from the upstream JSON schema and the default values from its sibling `src/generated_webgpu.silk`. To regenerate the bindings, rebuild the bridge and compare every initialized field against Dawn using both Silk backends, run the following from the repository root with the original Silk checkout alongside it.

```sh
python3 gpu/webgpu/sys/generate.py ../modules/lib/native/modules/gpu/webgpu/sys/abi/generated_schema.json
sh gpu/prepare.sh
python3 gpu/webgpu/sys/check_init.py
```

[extensions.c](extensions.c) adapts the native extensions in the original Silk's
`gpu/webgpu/sys/native/callbacks.c` at f87d6157. It supplies chained
descriptors for strict shaders, a disk cache, external texture memory
and fences, and native IOSurface operations on macOS. These extensions
are outside the generated WebGPU schema. String-view arguments use
addresses across the ABI boundary. Rebuild the library after changing
the bridge or updating the pinned headers.

For freestanding wasm32 builds the generator provides 202 `extern`
functions using [the browser host](../../browser/). Pass record arguments
by address as on the native bridge. Future results use the 64-bit ID.
Use `--cfg wasmHostImports` when linking. Native dynamic loading and LP64
layout checks are excluded from freestanding builds.

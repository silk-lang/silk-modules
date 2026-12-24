# Native WebGPU

[webgpu](webgpu/lib.silk) owns the device, validates resource handles, and records command buffers. [webgpu_sys](webgpu/sys/lib.silk) exposes the low-level WebGPU API. Both have independent package manifests. [The sample project](silk.toml) imports them alongside the graphics packages to test PNG readback, depth rendering and animated glTF.

## Running

On x86-64 Linux, use a C11 compiler, a C++ linker, curl, tar, sha256sum and a Vulkan adapter with WebGPU support. From the repository root, build a local library from the same Dawn v20261027.184652 release pinned in the original Silk. The preparation script verifies the SHA-256 digest before extracting anything. It writes the archive, headers, libraries and objects under `build/gpu/`. The rest of the repository can run without this download.

```sh
sh gpu/prepare.sh
cd gpu
silk run --backend=direct
silk run --backend=llvm -O3
```

## Browser

Run [the browser checks](browser/README.md) with `sh gpu/check_browser.sh`
from the repository root. The Silk WebAssembly guest drives Chromium
WebGPU through a JavaScript host. It checks the same six shader workloads
and 4,096 compute outputs as the native suite, plus actual canvas pixels
after resizing. Direct and LLVM both passed on Chromium with SwiftShader.

## Additional native targets

On macOS arm64 or x86-64, run `sh gpu/prepare.sh` with Xcode command line
tools installed. This selects the matching pinned Dawn archive and links
`build/gpu/libsilk_dawn.dylib` with the Metal and IOSurface frameworks.

On x86-64 Windows, run `python gpu/prepare_windows.py` from an x64 Visual
Studio developer shell with the Windows SDK, Clang, LLD, tar and Python
3.8 or newer on PATH. The script verifies pinned Dawn and DXC archives and
writes `silk_dawn.dll`, `dxcompiler.dll` and `dxil.dll` to `build/gpu`.
Keep these files together and include that directory on PATH at runtime.

Run `silk run --target tests --backend=llvm -O3` from `gpu/webgpu/tests` for
a native Metal or D3D12 check. The Linux host has cross-compiled both test
entry points and all three Windows C translation units. Native Apple and
Windows linking and GPU execution remain unverified.

## Linux checks

On hosts with Chromium's SwiftShader installation, select software Vulkan by setting `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json` in the environment. The headless suite requires no display. For the optional window test, set `SILK_GPU_X11=1` on an isolated, unobscured 24-bit X11 screen such as Xvfb. The test maps an Xlib window, configures the swapchain, presents, verifies the color through XGetImage, and repeats after resizing.

The [six WGSL workloads](shaders) and [reference PNGs](expected) come from `modules/lib/native/modules/gpu/webgpu/{examples/shaders,tests/pixels/expected}`. The [test driver](main.silk) uses the channel tolerance of 2 from the original Silk's `task_pixels.silk`. The triangle allows 48 edge pixels above tolerance, MSAA allows 128 and the other workloads allow zero. The test also reads all 4,096 compute values as little-endian 32-bit integers. Local SwiftShader runs matched five references byte for byte and had a maximum channel difference of 1 in MSAA.

## Coverage

The suite also checks invalid shader diagnostics, stale handles, invalid ranges, indexed depth rendering with the Fresnel WGSL fixture, and runtime shader generation on the animated tower. The tower uses an orthographic projection and tests the pixels corresponding to the M3b picking rays before bending, at peak bend and after seeking back.

The [extension suite](webgpu/tests) tests asynchronous adapter and device requests, capability snapshots after driver unload, feature and limit negotiation, persistent caching, shader diagnostics, asynchronous pipeline compilation, mapped buffers, texture views, SPIR-V, render bundles, query resolution, and invalid external memory and fence descriptors. On Linux run it from `gpu/webgpu/tests` with `silk run --target tests --backend=direct -O3` or `--backend=llvm`. The two-device Metal IOSurface check and the Windows D3D12 entry point have only been cross-compiled. The [WebAssembly host allocator](webgpu/README.md#webassembly-host-memory) has separate Node checks for both backends.

The full native pixel driver currently targets x86-64 Linux. The convenience API records one active command encoder per device. The extended descriptors support multiple vertex streams, color targets, stage-specific shader constants and depth-only pipelines. The [raw bindings](webgpu/sys) expose all 202 functions and the full descriptors. This workspace uses SwiftShader to verify pixels and Mesa lavapipe for benchmarks. Physical hardware throughput remains unverified.

The [benchmark package](bench) ports the five CPU workloads and provides an interleaved comparison against a local original Silk release build. It checks the final storage bytes or every rendered channel before emitting a timing record. On Linux x86-64, a second comparison measures recording thread CPU time to help distinguish submission costs from scheduling delays.

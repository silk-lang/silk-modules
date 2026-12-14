# Native WebGPU

[webgpu](webgpu/lib.vel) owns the device, validates resource handles, and records command buffers. [webgpu_sys](webgpu/sys/lib.vel) exposes the low-level WebGPU API. Both have independent package manifests. [The sample project](vel.toml) imports them alongside the graphics packages to test PNG readback, depth rendering and animated glTF.

## Running

On x86-64 Linux, use a C11 compiler, a C++ linker, curl, tar, sha256sum and a Vulkan adapter with WebGPU support. From the repository root, build a local library from the same Dawn v20261027.184652 release pinned in Silk. The preparation script verifies the SHA-256 digest before extracting anything. It writes the archive, headers, libraries and objects under `build/gpu/`. The rest of the repository can run without this download.

```sh
sh gpu/prepare.sh
cd gpu
vel run --backend=direct
vel run --backend=llvm -O3
```

On hosts with Chromium's SwiftShader installation, select software Vulkan by setting `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json` in the environment. The headless suite requires no display. For the optional window test, set `VEL_GPU_X11=1` on an isolated, unobscured 24-bit X11 screen such as Xvfb. The test maps an Xlib window, configures the swapchain, presents, verifies the color through XGetImage, and repeats after resizing.

The [six WGSL workloads](shaders) and [reference PNGs](expected) come from `modules/lib/native/modules/gpu/webgpu/{examples/shaders,tests/pixels/expected}`. The [test driver](main.vel) uses the channel tolerance of 2 from Silk's `task_pixels.silk`. The triangle allows 48 edge pixels above tolerance, MSAA allows 128 and the other workloads allow zero. The test also reads all 4,096 compute values as little-endian 32-bit integers. Local SwiftShader runs matched five references byte for byte and had a maximum channel difference of 1 in MSAA.

## Coverage

The suite also checks invalid shader diagnostics, stale handles, invalid ranges, indexed depth rendering with the Fresnel WGSL fixture, and runtime shader generation on the animated tower. The tower uses an orthographic projection and tests the pixels corresponding to the M3b picking rays before bending, at peak bend and after seeking back.

The [extension suite](webgpu/tests) tests device feature negotiation, persistent caching, asynchronous pipeline compilation and invalid external memory and fence descriptors. On Linux run it from `gpu/webgpu/tests` with `vel run --target tests --backend=direct -O3` or `--backend=llvm`. The two-device Metal IOSurface check and the Windows D3D12 entry point have only been cross-compiled. The [WebAssembly host allocator](webgpu/README.md#webassembly-host-memory) has separate Node checks for both backends.

The current native build targets x86-64 Linux. Browser hosting and canvas surfaces, macOS and Windows provisioning, polling device creation, and complete Silk descriptor and diagnostics wrappers are still outstanding. The example uses SwiftShader for verification in this workspace. Throughput on physical GPUs and performance relative to Silk have not been established.

The [benchmark package](bench) ports the five CPU workloads and provides an interleaved comparison against a local Silk release build. It checks the final storage bytes or every rendered channel before emitting a timing record.

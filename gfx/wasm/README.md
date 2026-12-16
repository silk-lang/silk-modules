# Gfx WebAssembly

Run from the repository root with Vel and wasm-ld on PATH, or set VEL and
WASM_LD to absolute paths. Node 24 and the pinned development dependency
are only needed for headless Dawn tests.

```sh
sh gfx/wasm/build.sh all direct
sh gfx/wasm/build.sh all llvm
npm ci --prefix gfx/wasm --ignore-scripts
VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json node gfx/wasm/check.mjs --no-build
```

Omit VK_DRIVER_FILES on a host with a supported Vulkan driver. The checker
rebuilds the guests if --no-build is omitted. Each build also accepts core,
motion, showcase or smoke in place of all. Output goes to build/wasm/direct
or build/wasm/llvm. Serve the resulting directory over HTTPS or localhost.
Browser entries use ES modules with no npm runtime dependency.

```js
import {createGfx} from './gfx.mjs'
const app = await createGfx({canvas: document.querySelector('canvas'), width: 512, height: 256})
try {
  app.renderFrame(0)
  const {pixels} = await app.renderReadback(0.5)
  console.log(pixels.length)
} finally {
  await app.dispose()
}
```

The other factories are createGfxMotion in gfx-motion.mjs and
createGfxShowcase in gfx-showcase.mjs. They accept explicit wasmBytes,
wasmUrl, canvas and gpu overrides. The browser test-page.html exposes
runGfxM1bSuite() and gfx-smoke.html exposes runGfxSmokeSuite().

## Coverage

All 51 named reactor exports from lib/gfx/modules/{wasm_core,wasm_motion,
wasm_showcase,gfx_wasm_smoke} are built from Vel. Each instance has one
live renderer. Commands use borrowed synchronous input/output spans in
place of the Silk webgpu C imports. Use the supplied host and wrappers
together. Polling observes asynchronous completion without suspending a
Vel stack or retaining a guest buffer across memory growth.

- Core covers animated checker cube, sprite, canvas sizing, aligned and
  unaligned RGBA readbacks, validation errors, device loss, generation
  checks, recreation and slab relocation.
- Motion covers the two caption grid, seeking, clipping, reflow, independent
  sibling crops, RGBA16Float premultiplication checks, live display,
  material spheres and the animated tower. The fixture rasterizes Latin
  and Arabic from the uploaded face in Vel. The most recent face supplies
  both runs. The fallback name is validated but multi-face fallback and
  general UI tree revision tracking remain open. The fixed tower evaluates
  the two joints and radial morph directly from the sample geometry.
- Showcase covers variable font extrusion, dynamic 3D text bounds, the
  original typed orb graph lowered to live WGSL, mood palettes, podium,
  rings, monoliths, 24 moving lights, orbit camera and post controls.
- Smoke renders twice and fences the queue after each submission.

The browser renderer shares the Vel primitive meshes, camera math, text
extrusion and shader graph with the native code. WebGPU uses a depth
shadow map, HDR scene pass and combined post pass. Forward lighting,
ambient occlusion, depth blur, bloom, tone mapping and edge smoothing
use simpler algorithms than the original clustered and multipass studio
renderer. Materials, environment lighting and mesh detail differ. The
WebGL2 SDR fallback is included for browser testing.

The scene and full engine profiles share [light clustering](../engine/clusters.vel) with the native renderer. Above 16 lights, the guest appends 256 cluster masks to the instance index upload. Sparse surface draws use separate index storage and follow the linear light loop. The [engine check](engine-check.mjs) compares readbacks at 16 lights and after eight distant lights activate clustering.

## Validation

The headless test compares frame, shader and geometry results between
compilers on one adapter, validates no live allocations or pending work
after disposal, and enforces the upstream compressed and raw size budgets.
Steady core uploads are 256 bytes per frame versus the upstream 4096-byte
budget. Telemetry counts instrumented queue operations. Individual
WebGPU method calls are excluded. Timings are CPU submit measurements. Matching hashes
on SwiftShader do not establish parity with Silk, browser canvas behavior,
WebGL2, or hardware GPU performance. Browser testing remains separate.

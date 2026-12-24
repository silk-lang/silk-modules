# Gfx WebAssembly

Run from the repository root with Silk and wasm-ld on PATH, or set SILK and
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
wasm_showcase,gfx_wasm_smoke} are built from Silk. Each instance has one
live renderer. Commands use borrowed synchronous input/output spans in
place of the original Silk webgpu C imports. Use the supplied host and wrappers
together. Polling observes asynchronous completion without suspending a
Silk stack or retaining a guest buffer across memory growth.

- Core covers animated checker cube, sprite, canvas sizing, aligned and
  unaligned RGBA readbacks, validation errors, device loss, generation
  checks, recreation and slab relocation.
- Motion covers the two caption grid, seeking, clipping, reflow, independent
  sibling crops, RGBA16Float premultiplication checks, live display,
  material spheres and the animated tower. The fixture rasterizes Latin
  and Arabic from the uploaded face in Silk. The most recent face supplies
  both runs. The fallback name is validated but multi-face fallback and
  general UI tree revision tracking remain open. The fixed tower evaluates
  the two joints and radial morph directly from the sample geometry.
- Showcase covers variable font extrusion, dynamic 3D text bounds, the
  original typed orb graph lowered to live WGSL, mood palettes, podium,
  rings, monoliths, 24 moving lights, orbit camera and post controls.
- Smoke renders twice and fences the queue after each submission.

The browser renderer shares the Silk primitive meshes, camera math, text
extrusion and shader graph with the native code. WebGPU uses a depth
shadow map, HDR scene pass and combined post pass. Forward lighting,
ambient occlusion, depth blur, bloom, tone mapping and edge smoothing
use simpler algorithms than the original clustered and multipass studio
renderer. Materials, environment lighting and mesh detail differ. The
WebGL2 SDR fallback is included for browser testing.

The scene and full engine profiles share [light clustering](../engine/clusters.silk) with the native renderer. Above 16 lights, the guest appends 256 cluster masks to the instance index upload. Sparse surface draws use separate index storage and follow the linear light loop. The [engine check](engine-check.mjs) compares readbacks at 16 lights and after eight distant lights activate clustering.

## Studio frame pipeline (WebGPU)

On WebGPU the scene and full guests hand their frame to the Studio guest
(`studio/main.silk`), which runs the native `CanvasEngine` over the C-ABI WebGPU
host and shares the page's `GPUDevice`. `EngineHost` composites its output and
the UI overlays into the canvas. WebGL2 and failures fall back to the compact
renderer, and `studioFrames`/`studioFailures` count each path.

- Retained instances: up to 256 per frame, above that the frame falls back.
- Sparse draws use engine-owned custom meshes and albedo textures
  (`createCustomMesh`, `createAlbedoTexture`, `setSparseDraws` in gfx/engine).
  They sit above the canvas target, so text, layer and post changes keep them.
  A resize or a pipeline rebuild drops the GPU copies and the next frame
  uploads them again from the CPU copies. engine.mjs uploads a mesh once and a
  surface texture once per pixel generation, and `engine-check.mjs` checks a
  textured quad before and after text, layer and resize changes.
- Surfaces become composer layers (world planes with depth). Overlays are still
  composited in JS.
- The npm package embeds the guest (`silk.studio` section) in the full profile
  only; core stays within its 1 MiB budget and keeps the compact renderer.
- The LLVM build links with a 16 MiB stack, like the other LLVM guests.
  `CanvasEngine` is about 85 KiB, and the driver links LLVM Wasm with
  wasm-ld's 64 KiB default stack and ignores `-Wl` flags. `build.sh` therefore
  points `SILK_CLANG` at a temporary directory whose `wasm-ld` adds
  `-z stack-size=16777216`. The Direct linker's default stack is 1 MiB.

## Validation

The headless test compares frame, shader and geometry results between
compilers on one adapter, validates no live allocations or pending work
after disposal, and enforces the upstream compressed and raw size budgets.
Steady core uploads are 256 bytes per frame versus the upstream 4096-byte
budget. Telemetry counts instrumented queue operations. Individual
WebGPU method calls are excluded. Timings are CPU submit measurements. Matching hashes
on SwiftShader do not establish parity with the original Silk, browser canvas behavior,
WebGL2, or hardware GPU performance.

## Browser suites and demos

Build all guests and both engine profiles, run `npm run build` in the
package, then run these from the repository root. Set CHROME_BIN to a
Chromium with WebGPU. On Linux they select SwiftShader.

```sh
node gfx/wasm/run-browser-tests.mjs
node gfx/wasm/run-gfx-smoke.mjs
node gfx/wasm/verify-demos.mjs
```

The first two port lib/gfx/web's M1b and smoke suites with their budgets.
The verifier opens the [demo gallery](web/demos/index.html) at DPR 2 and
checks the spatial UI, typography extrusion, SVG workshop and worker swarm
demos. Set GFX_BACKEND=llvm to serve the LLVM guests. All four demos pass
on both backends.

## Browser comparison with the original Silk

Both sides ran the same M1b and M2 browser suite (`run-browser-tests.mjs`,
the original Silk's `lib/gfx/web/run-browser-tests.mjs` at f87d615 built with
`$ORIGINAL_SILK task build-wasm`) in headless Chromium 1243 on SwiftShader. Every run
passed its gates and budgets. The original Silk copy of the runner only gained
`--no-sandbox` and the profile cleanup retry that the Silk runner already has.
Values are medians of 7 interleaved runs (Silk release 691) on a shared 4-core
VM, so millisecond values are noisy.

| Metric | Original Silk | Silk Direct | Silk LLVM |
|---|---:|---:|---:|
| core compile (ms) | 5.8 | 3.6 | 3.7 |
| core instantiate (ms) | 0.2 | 0.6 | 0.7 |
| core ready (ms) | 189.9 | 38.1 | 39.1 |
| core first frame (ms) | 5.1 | 3.0 | 2.8 |
| core steady frame, mean (ms) | 0.51 | 0.11 | 0.07 |
| core steady frame, p95 (ms) | 1.7 | 0.3 | 0.2 |
| core WebGPU calls per steady frame | 46 | 2 | 2 |
| core upload bytes per steady frame | 272 | 256 | 256 |
| motion compile (ms) | 45.7 | 7.7 | 7.9 |
| motion ready (ms) | 160.3 | 43.3 | 43.4 |
| motion first frame (ms) | 2310.9 | 79.5 | 83.0 |
| core size, raw / gzip (bytes) | 407,585 / 138,469 | 29,587 / 13,426 | 34,028 / 14,481 |
| motion size, raw / gzip (bytes) | 11,923,386 / 4,602,054 | 573,089 / 197,710 | 624,462 / 217,977 |

The call counts are instrumented host imports, and the Silk guests call a
coarser JavaScript host than the original Silk's per-function WebGPU bridge, so they do not
compare WebGPU work one to one. The size gap reflects that host split and how
much code each reactor links; it is not a feature difference, since both
sides pass the same gates. This suite does not
cover the Studio pipeline; the engine comparison below does.

### Engine reactor against the Studio guest

The `full` profile of both npm packages rendered the same scene (64 boxes and
tori, 8 point lights, default sun and post effects, 512x512) through
`createEngine` and `renderFrame`. The original Silk is `lib/gfx/packages/gfx` at f87d615
with its committed `gfx-full.wasm`; Silk is this package built from LLVM guests,
and every Silk frame went through the Studio guest (`studioFrames` 71 of 71).
The runs used Dawn from the `webgpu` npm package on the same SwiftShader Vulkan
driver as Chromium, not a Chromium page, and waited on
`onSubmittedWorkDone` after each frame. Values are medians of 5 interleaved
runs with a load average near 8, so they are noisy.

| Metric | Original Silk | Silk LLVM |
|---|---:|---:|
| createEngine (ms) | 101 | 135 |
| first frame (ms) | 510 | 737 |
| steady frame, median of 60 (ms) | 167 | 173 |
| gfx-full.wasm raw / gzip (bytes) | 12,148,583 / 4,666,362 | 6,309,755 / 2,757,718 |

Steady frames are within 4%. The first Silk frame is about 45% slower: the
Studio guest compiles its pipelines and uploads the custom resources during
that frame, in up to three rebuild rounds. Prewarming those pipelines in
`createEngine` is the open fix, and a Chromium page run of this scene is still
to do. The Silk gzip size includes the embedded Studio guest.

In headless Chromium 1243 (SwiftShader Vulkan, under Xvfb), with the LLVM
build, `node gfx/wasm/bench-engine.mjs <silk dist> <silk dist> 3` gave these
interleaved medians. `firstCpu` is the synchronous part of the first frame and
`firstGpu` the wait for the device to go idle.

| Metric | Original Silk | Silk |
|---|---:|---:|
| created (ms) | 295 | 288 |
| first (ms) | 314 | 345 |
| firstCpu (ms) | 15 | 24 |
| firstGpu (ms) | 293 | 315 |
| steady (ms) | 58 | 54 |
| gfx-full.wasm raw / gzip (bytes) | 12148583 / 4741100 | 6310100 / 2825574 |

Before the change below the Silk first frame took 391 ms. Like the original Silk, the Studio
renderer now builds the cluster pipeline, the shadow pipelines and each mood's
environment cube on first use instead of at init. Set `BENCH_COUNT=1` to log
the pipelines and textures each package creates, `BENCH_PROFILE=1` for main
thread self times and `BENCH_SHOT=<prefix>` to save both canvases.

The demo verifier waits `DEMO_WAIT_MS` (90 s on Linux, where the original Silk and Silk both
draw the typography demo at about 0.3 fps on SwiftShader). `DEMO_CHROME_LOG=1`
forwards Chrome's GPU log lines.

## UI surfaces

The full profile lays out UI surfaces with the Silk UI guest. Text is
measured, shaped and drawn with the engine's registered faces, so raster
and `extrudeUiSurface` share fonts, fallback and line breaks. Each text
node wraps at its laid out box width. Paint order and the hit mirror
follow CSS stacking: siblings sort by the z-index of positioned elements,
the mirror lists targets topmost first, and `pointer-events: none` nodes
are skipped. The guest sizes a text node from its single line advance, so
grid and flex tracks with automatic sizes can grow to fit an unwrapped
paragraph before it wraps.

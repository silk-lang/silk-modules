# @silkui/gfx

The TypeScript API, worker protocol, optional Effect service and declarative
Effect UI bindings are adapted from the upstream lib/gfx/packages/gfx
workspace. The bundled core and full reactors are built with Silk. When
a caller supplies an original Silk binary, the original generated bindings still
handle it.

| Import | Use |
| --- | --- |
| @silkui/gfx | Plain engine, instance table, frame packets, matrices, picking, materials and light types |
| @silkui/gfx/worker | Dedicated Web Worker, OffscreenCanvas and SharedArrayBuffer render thread |
| @silkui/gfx/effect | GfxEngine service, AssetLoader and deterministic test engine |
| @silkui/gfx/effect-ui | Scene tree, host, component DSL and pointer subscriptions |
| @silkui/gfx/wasm | Bundled gfx-scene.wasm |
| @silkui/gfx/wasm-full | Bundled gfx-full.wasm with SVG, extrusion and isolated retained UI surfaces |

The base and worker entry points have zero npm runtime dependencies.
The optional entry points use Effect v4 and @effect/ui.

```ts
import { Camera, createEngine, Light, Material, PostFx } from '@silkui/gfx'

const canvas = document.querySelector('canvas')!
const engine = await createEngine({ canvas, width: canvas.width, height: canvas.height })
engine.instances.reserve(1)
engine.instances.set(0, { geometry: 'torus', material: Material.defaultMaterial })
engine.instances.setTransform?.(0, 0, 1, 0, 0.5, 0, 0, 1, 1, 1)
engine.instances.compose(1)
engine.instances.render({
  timeSec: 0,
  aspect: canvas.width / canvas.height,
  camera: Camera.defaultCamera,
  sun: Light.defaultSunLight,
  postfx: PostFx.defaultPostFx,
  lights: [],
}, 1)
await engine.gpuIdle()
engine.dispose()
```

## From a source checkout

Use Node 24, Silk and optionally wasm-ld. Set SILK and WASM_LD to absolute
paths if they are outside PATH. Start in the silk-modules repository root.

```sh
npm ci --prefix gfx/packages --ignore-scripts
npm run sync-wasm --prefix gfx/packages/gfx
npm run build --prefix gfx/packages
npm test --prefix gfx/packages
npm run typecheck --prefix gfx/packages
npm run test:isolation --prefix gfx/packages
npm ci --prefix gfx/wasm --ignore-scripts
VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json node gfx/wasm/engine-check.mjs
```

Use GFX_BACKEND=llvm for both sync-wasm and build to test LLVM assets.
The full profile embeds a direct-compiled Silk UI guest in a custom section
for both backends. It shares the browser UI bridge's opcodes. Keep custom
sections when optimizing this binary. The checker uses a texture in place
of a browser swapchain and exercises the real GPU queue. Use a valid
local Vulkan driver when SwiftShader is unavailable.

## Scope of verification

The SK3D decoder, per-instance LOD and culling, three shadow cascades,
PBR and post shaders, primitive meshes, font outlines and SVG extrusion
share the native gfx implementation. Silk owns retained transforms and
instance slots. Reacquire memory views after allocations that can grow
the Wasm memory. The host owns asynchronous WebGPU work, textures and
generational surface handles. Each module has one live scene.

Tests cover the original 57 npm cases, package installation without peer
dependencies, WebGPU presentation and disposal, retained and direct frame
rendering, text geometry, full-profile SVG and UI overlays, hits,
surface cycles, SVG extrusion and a textured sparse draw. Direct and LLVM
produced matching frame hashes in headless SwiftShader tests.

Remaining differences include browser swapchain and dedicated worker
execution on hardware, exact original Silk frame and timing comparisons, partial
UI mutation coverage inherited from the web guest, approximate UI text
measurement, and limited font fallback and multiline extrusion. UI
surfaces currently composite from the guest's layout records. World
planes use projected overlay quads without depth occlusion. Surface
ordering dependencies reject cycles but do not implement every nested
canvas operation. The programmable orb graph supports Fresnel, speed,
mood and custom WGSL. Additional graph controls, transparency ordering,
full pipeline error reporting and device recovery need further work.

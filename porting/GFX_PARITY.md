# GFX 3D parity with lib/gfx

This table compares the gates and tests of the original Silk code in
`lib/gfx` with the Silk port. Every row was checked by grep in both trees,
and the Silk side was run on this branch with `silk task graphics gfx both`
(Direct and LLVM) unless the row says otherwise. Plain counts are at the end.

## Gates of modules/tests/src

| Original gate | Silk check | Status |
| --- | --- | --- |
| main.silk gate 1, scene and math | `gfx_render/tests/main.silk`, `gfx/tests.silk` | covered |
| gate 2, timeline and spring | `gfx/example/src/tracks.silk`, `motion/tests.silk` | covered |
| gate 3, render graph | `gfx_render/tests/main.silk` | covered |
| gates 4, 5, 6, 8, 9 | `motion/tests.silk`, `motion/gates` | covered |
| gate 7, resources | `gfx_render/tests/main.silk` | covered |
| gate 10, scene free and motion grid | `gfx_render/tests`, `motion/gates` | covered |
| gate 11 and gate 15 | `gfx/tests.silk` | covered |
| gates 12, 13, 14, 16 | `gfx_render/tests/main.silk` | covered |
| gates 17, 18 | `motion/gates` | covered |
| gate 19, backend capabilities and WebGl2Sdr graph checks (m4) | `gfx_render/tests/main.silk` `gateBackendValidation` | covered, added here |
| gates 20, 21, 22 | `gfx/engine/example` | covered |
| gate 23, trim paths, extruded text, shader graph | `gfx/shader_checks.silk`, motion binding tests, `gfx/engine/example/shaped_tests.silk`, `gfx/engine/example/gate23_tests.silk`, `gfx_render/tests/gate23.silk` | covered: trim ratios, TypeMismatch and cycle rejection, byte-exact WGSL, Dawn compile and the Fresnel rim render, beveled "Hab" over 200 triangles, the trim path PNG through the gpu_scene renderer as in the original Silk (within 9 levels of the original Silk's PNG, 2 pixels over 8) and the gold "Hab" PNG, extruded at 1.25 units per em with the original Silk's unscaled depth and bevel, with the original Silk's gold pixel count (more than 1200, which the floor alone passes) plus the text area (10000 to 10600 warm pixels, the original Silk 10309) and mean text colour within 4 levels of the original Silk's (182.0, 180.3, 155.0): the original Silk renders the gold pale beige too, AgX desaturating the metallic highlights |
| gate 24, Metal escape hatch | `gfx/metal_escape/main.silk` | Linux branch covered; the darwin branch carries the original Silk's kernels and checks and cross-compiles for arm64 and x86_64 macOS (`gfx/metal_escape/cross.sh`), not run on Apple hardware |
| M0 gates 1, 2, 3 | `gfx_render/tests`, `motion/gates`, engine example (overlay part) | covered |
| M1 gates 1, 2, 4 | `motion/gates`, engine example (world planes) | covered |
| M1 gate 3, frame DAG with Mode 2 canvas node and backdrop filter chrome | `gfx/dag_checks.silk` (DAG), `gfx/api/tests/targets_tests.silk` (Mode 2) | covered |
| M2 gate 2, shaped text extrusion | `gfx/engine/example/shaped_tests.silk` | covered |
| M2 gate 4, sparse meshes | engine example | covered |
| M2 gates 1 and 3 | `gfx/svg/tests` | covered for SVG extrusion; not rechecked line by line |
| M3 gate 1 | `motion/gates` | covered |
| plan_m2, plan_m3, m3a, m3b, m3b2 | engine example, `motion/gates`, `gfx/svg/tests` | covered by the gates above where they share assertions; no separate mapping |
| gfx-api gate A, headless UI, extrusion, sparse draw and overlay at scale 2 | `gfx/api/tests/main.silk` | covered, added here |
| gfx-api gate B, collection-only font registration | `gfx/api/tests/main.silk` | covered |
| gfx-api gate C, cold zero-copy SVG fonts | `gfx/api/tests/main.silk` | covered, plus a check that the cold lazy source stays unopened |
| gfx-api gate D, CanvasEngine shared image negotiation | `gfx/api/tests/canvas_tests.silk`, `gfx/engine/example` RGBA and BGRA canvas tests | covered on Linux with the original Silk's assertions: feature negotiation against a consumer device, opaque default, one CPU frame per present through a Loom `CanvasPresenter`, resize, teardown order and the CPU-only engine. The zero-copy import branch needs IOSurface and runs only on Apple hardware |
| gfx-api gate E, device loss | `gfx/api/tests/main.silk`, engine example | covered |
| gfx-api gate F, input dispatch and events | `gfx/api/tests/main.silk` | covered, added here |
| gfx-api gate G, raycast | engine example | covered |
| Phase4a gates | `motion/gates/phase4a.silk` | covered: typed vs wire equivalence (hit mirror and byte-identical bake), SetSource before LoadImage and LoadIcon with a released resource, LoadStyleSheet Ready and Failed (128 nesting limit), the four rejected font and URL loads, the @font-face drain, dual-surface isolation with per-surface font families and keyframes, the reserved sheet rejections, the Blur fence and the CloseRoot and destroySurface purges, on Direct and LLVM -O3 |
| loom/tests | `gfx/loom/tests` (13 upstream cases) | covered |
| packages/gfx tests | `gfx/packages/gfx` vitest | covered (57 tests, run by the wasm job, not rerun here) |
| web browser tests | `gfx/wasm/check.mjs`, `engine-check.mjs` | covered, not rerun here |
| tasks.silk | `graphics/tasks.silk` | covered |

## Public names still missing

Counts come from every `pub fn|struct|enum|const|type` name in each original
module compared with the port.

- math, scene, gpu, svg, shader_graph, metal_escape, wasm_core, wasm_motion,
  gfx_wasm_smoke: none missing by name.
- advanced (4): `clusterCull csmShadow indirectCull pbrPhysical` are shader
  source names; the shaders live in `gfx/engine` under other names. No
  missing behaviour.
- render (17): shader and constant names (`ALPHA_*`, `LIGHT_*`, bloom and
  tonemap shaders, `pushMesh` and friends). Present as enum cases and WGSL in
  `gfx_render`. No missing behaviour.
- engine (77): `ERR_*` codes, `Raw*` structs and `*Owned` exports of the Wasm
  bindgen layer. The Wasm build exports its own ABI from `gfx/wasm`; these
  names are internal plumbing.
- scene_pipeline (72): internals of the original Silk frame pipeline. The port
  reimplements them in `gfx/engine` (studio, sparse, planes, overlay, postfx).
  No observable behaviour is missing apart from what the gates above list.
- gfx (51): the native `Engine` facade. Now present in `gfx/api`:
  `UiExtrudeOptions UiExtrudeResult uiApplyWire uiDispatchInput uiTakeEvents`
  plus `uiApplyMutations uiHitTest extrudeUiSurface setOverlaySurfaces
  readbackRgba stats`, and the targets `WindowTarget ExternalTarget
  RenderTarget forWindow forExternal fromReadyWindow fromReadyExternal
  renderToView resize unconfigureWindow dispose`, world planes `WorldPlane
  setWorldPlanes raycastWorldPlanes`, Mode 2 `setMode2Root hasMode2Root
  bindCanvasSurface` and `uiRootEventCount uiFocusSurface
  setUiSurfaceEmitResizeEvents resizeUiSurface uiLayoutSurface`, the
  `CanvasEngine` wrapper of gate D, `PointLight.withOrb setPointLights`,
  `ShaderGraphRequest.withCustomWgsl updateShaderGraphSync startShaderGraph
  pollShaderGraph`, several live UI surfaces at once (`provideNodes` gives
  each extra root its node arena, as SurfaceRuntime keeps one tree per
  surface) and world planes that sample a linear RGBA16Float mip chain of
  their surface (`worldPlaneMipLevels`). renderToView takes a caller texture
  with CopyDst usage rather than a view: the engine renders into its own
  target and copies the result out, WebGPU copies need a texture, and a
  view cannot be traced back to its texture (Dawn has no
  `wgpuTextureViewGetTexture`). Rendering straight into a caller view would
  need a blit pipeline per caller format, which the texture form avoids.
- motion (12): `applyWire dispatchInput takeEvents uiTree` are present as
  `UiHost.applyWireTo` and `StyledUiTree.dispatchInput/takeEvents/tree`.
  Mode 2 (`ExternalSurfaceBinding renderMode2SurfaceToView`) is
  `OP_SURFACE` binding a canvas node plus `StyledUiTree.rasterizeRootWith`,
  driven by the facade's Mode 2 root.
  The rest (`bakeIfDirty mirrorTreeUploads syncAndClearUploads
  collectSurfaceSnapshot meshDraw extrudeSurfaceText`) are covered by
  `motion/gpu` SurfaceBaker and `gfx/api` under other names.
- loom (43): mostly test scenes and erased helpers. `viewport3dSurface`
  and `WorldPlaneTarget` are present: `ReconciledFrame.worldPlaneTargets`
  lists pickable planes with root-first ancestor keys, node indices and
  event masks, plane hits index that list, and an active
  `viewport3dSurface` sets `hasMode2Root mode2Root mode2CanvasId`, as does
  `viewport3d` inside a UI overlay or plane (its nearest UI surface). The
  Loom host composes through the engine rather than the `gfx/api` facade,
  so it does what `Engine.setMode2Root` does there: the root layer is drawn
  over the full canvas and the scene shows through its canvas node
  (`mode2RootComposesOverTheCanvas` in `gfx/loom/tests/typed_tests.silk`).
  Picking on that layer still uses its overlay transform.
- ui_bridge (2): `createWithFonts engineRef`, facade plumbing.
- wasm_showcase (4): studio texture and plinth helpers of the showcase app.

## Fixed on this branch

- Gate 19 ported with the original Silk's assertions.
- Gate 24 darwin branch gained original Silk's invalid source check and kernels.
- `gfx/api`: native Engine facade and gfx-api gates A, D (CPU path), E and F.
- `CanvasEngine.setOverlayTextures`: engine textures composited over the frame.
- Overlay bind groups that sample engine textures are built with the custom
  uploads, so a restack no longer leaves them pointing at freed views.
- `StyledUiTree` applied no listener changes from the wire, so no pointer or
  click event reached a listener. It now applies `SetListeners` and
  `SetPassiveListeners`.
- The graphics `gfx` suite now runs `gfx/api/tests` and `gfx_render/tests`.
- Render targets on the facade: Window (presented through a configured
  surface, checked against the Headless frame under X11 with
  `SILK_GPU_X11=1`), External (renderToView only, Engine.render refused) and
  Headless.
- Mode 2: canvas nodes bound with `OP_SURFACE` show the 3D frame; the
  painter now draws bound canvases in paint order, so chrome above a canvas
  stays above it.
- Textured world planes through the engine's custom uploads; their bind
  groups are rebuilt with the uploads like overlay groups.
- Closed roots purge their queued root events and hand their node storage to
  the next root, so a facade can create and destroy surfaces repeatedly.

## Counts

Of the 33 rows above, 32 are covered and 1 is partial (the darwin branch of
gate 24, compiled but not run on Apple hardware). Catalog rows moved to ported: math, scene, gpu, svg,
shader_graph, wasm_core, wasm_motion and gfx_wasm_smoke.

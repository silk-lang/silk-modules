---
name: GFX 3D parity
description: Read before GFX 3D work in silk-modules (gfx*, motion*, gfx/loom, gfx/wasm)
---
State 2026-12-17 (verify; things move fast).

- GFX 3D (remaining-work item 12) reached parity in 19 PRs into silk-modules main, the last being PR 249 (main fbdc046). The coverage table is porting/GFX_PARITY.md: 32 of 33 original gate rows are covered. The only partial row is gate 24 darwin, which cross-compiles (gfx/metal_escape/cross.sh) but has never run on a Mac.
- Benchmarks against the original Silk: gfx/bench/README.md (CPU, glTF, shaped extrusion), gfx_render/bench, gfx/engine/bench/frame, gfx/wasm/README.md (browser). Silk matches or beats the original Silk everywhere; browser first frame is within about 10%.
- GPU tests run on SwiftShader: VK_DRIVER_FILES=/opt/pw-browsers/chromium-1243/chrome-linux64/vk_swiftshader_icd.json after `sh gpu/prepare.sh`. Run `silk task graphics gfx both` for the GPU suites.
- Wasm guests need Silk release 691 or newer, because 687 fails on __builtin_trap. The LLVM Studio guest needs a 16 MiB stack (wasm-ld wrapper in gfx/wasm/build.sh). Run `npm ci --prefix gfx/wasm --ignore-scripts` before qa.mjs.
- Studio (the original Silk frame pipeline) is the engine default; Compact is opt-in.
- Open: the UI layout guest wrapped the typography dropcap into 4 lines where the original Silk gives 7 (browser wrapping fixed in PR 241; recheck gfx/wasm verify-demos typography now that text goes through css_layout); macOS and Windows runs belong to item 15 (real-machine verification).
- The original Silk bug: GeometryKind.Plane.toU32() returns 5, which is the cone code (see gfx/engine/bench/frame README).

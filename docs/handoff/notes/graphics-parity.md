---
name: Graphics and codecs parity
description: Read before working on vel-modules graphics/, codec/, jpeg/, image_codec/, png_codec/
---
Work "Bring graphics and codecs to parity" (Dec 16-17). Verify before relying on it.

Setup that works in a cloud container:
- `VEL_HOME=$HOME/.vel sh ../vel/install.sh --release <CI's VEL_RELEASE>`.
- GPU suites: `vel task graphics prepare` (Dawn), `apt-get update && apt-get install -y --no-install-recommends mesa-vulkan-drivers` (lavapipe). Browser suite: `CHROMIUM=$(ls /opt/pw-browsers/chromium-*/chrome-linux*/chrome) vel task graphics renderer both`.
- The original Silk for comparisons: `SILK_RELEASE='v0.1.0-dev.119+69cd26ea5991' sh ../silk/install.sh`.
- Byte comparisons with the original Silk: `sh graphics/filter_compare.sh ../modules`, `python3 graphics/vector/bench/compare.py --api`, `python3 codec/compare.py --modules ../modules`, gpu_scene tests require all 7 upstream scenes equal the original Silk.

Merged on vel-modules main: PRs 20 (gpu_scene), 67 (stroker, byte-exact), 71 (strips/flatten/paint, 6/6 bench images exact), 78 (filters, 157 cases exact), 79 (codecs, faster than the original Silk), 81 (UI scene), 85 + 158 (UI renderer, transformed/perspective layers), 141 (handle-count fix), 145 (blur faster than the original Silk), 151 (scene replay ordering). vel PR 28 (compiler fixes).

LESSON: PR 85 merged with Loom CI jobs red because only "Linux" checks were awaited; main broke for everyone. Wait for EVERY check run before merging. Also run `xvfb-run -a sh loom/check native direct` for ui_renderer changes (loom-components-demo --check requires GPU handle count stable between frames 0 and 1).

Later Dec 17: 163 (the original Silk scene API), 208 (typed submit faster than the original Silk), 216 (encode, PathCache icons), canvas images for Loom (`Canvas.image`), glyph bench (graphics/vector/glyph_bench); vel PR 36 (direct cvtt fast path). PR 239 (pack from per-kind lists; dense encode level with the original Silk on LLVM, 1.2x on Direct).

Follow-ups Dec 17: 247 (gpu_scene wasm32 + `vel task graphics scene-browser`), 250/253 (silkui typed adders, scroll cull like the original Silk: feed paint 37 to 3.4 ms), 260 (all comparison tables refreshed on vel 716), 268 (scene stores 96-byte `Slim` records + cold list; `Scene.primitive()` returns by value; replay faster than the original Silk), 270 (submit-only bench).

Open gaps: feed submit via full `Primitive` 1.25x the original Silk (caller builds 312-byte record; typed adders beat the original Silk); direct backend 1.1-1.7x the original Silk LLVM (compiler codegen); strict-math shader needs Metal (real-machine pass); svg, silkui, ui_js filters pass one-line blur scratch (slow path); `default`/`inline` are Vel keywords so the original Silk's `default()` is `defaults()`.

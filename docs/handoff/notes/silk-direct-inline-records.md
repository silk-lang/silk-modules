---
name: Silk direct: cross-module inline records, SLP, SVG gap
description: Read before touching silk wasm_inline records, direct SLP, or the SVG/fonts direct gap
---
Dec 17 evening. Verify before relying on it.

- Direct -O3 inlines imported functions only through byte records (backend/wasm_inline.silk recordGuard/recordCalls, decode, inlineImports budget 320; caller >1024 held takes only requested or cost<=16 records). Records are built from POST-prepare SSA in compile_unit (`canRecordLeaf` decides BEFORE prepare on pre-opt held count; recordGuard caps 72 held / 255 values / 24 blocks).
- vel PR 49 bt branches; PR 50 records: wide offsets, rotates, counts, min/max, float ops/casts, mulhi, switches. PR 51 is an EMPTY no-op (opened from a stale branch after a failed push; always check `git push` succeeded before opening a PR). PR 52 4-lane SLP. PR 54 (530eaea) fixed Release bootstrap break (see silk-compiler-notes.md RELEASE PITFALL).
- PR 53 (c1862ec, release 729): records keep calls to public symbols (tag 68), udiv/sdiv/urem/srem (69-72), recordForwarder at O3, canRecordLeaf 128 -> 256; fold_inst cleanLoopIndex accepts 32-bit incomings; integer maps unrollPairs 1 (8 lanes).
- Record blockers still seen: returning "" (loads a private __silk_cv symbol), symbol constants, callers that are "large".
- Remaining (not started): regalloc 12 vs 15 GPRs (rax/r10/r11 are emitter scratch), caller-save around in-loop calls, XMM across calls; Loom update gap; GPU encode 1.2x; fonts records blocked by "" returns and large callers. Refresh differentials on the new release first (delete build/differential/<suite>/<backend>).
- Fonts on release 729 (direct vs the original Silk per pass Ir): code 1.23x, cjk 1.29x, emoji 1.15x, arabic 1.33x. cjk direct still calls unicode_data generalCategory/isDefaultIgnorable/decomposition and endian_le.readU16Le (LLVM inlines); needs non-leaf/larger cross-module inlining.
- SVG direct vs LLVM instrs 1.2-1.4x; mixedcurves gap: stack mem +28M, reg moves +19M of 84M. encodePixels keeps i/count/out spilled because unpremultiply call crosses the loop (needs caller-save splitting around in-loop calls).
- Debug recipe: scratch worktree with env SILK_REC_DBG=<name substring> printing record OK/FAIL + SSA (wasm_inline dbgNote) and leaf decisions in compile_unit; build svg harness with `silk --root . --backend=direct -O3 --cache-dir D -o out svg/render_harness/main.silk` in a silk-modules copy, workloads in build/differential/svg/workloads.

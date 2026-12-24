---
name: Silk direct backend: graphics vector fill/polygon gap
description: Read before speeding up silk direct codegen for graphics vector bench (fills, polygon rows)
---
Dec 17 evening. Verify before relying on it.

- Bench: silk-modules graphics/vector/bench (`silk build --target graphics_vector_bench --backend=direct -O3`, output .silk-cache/out). Prints per-scene ms; writes vector-*.rgba (sha256 to compare). For one scene, temporarily edit main.silk's `for (i: u32 = 0; i < 6` loop.
- LLVM vectorizes Rasterizer.fill: the solid-run blend `run[k] = c+fade(run[k],inverse)` (pmuludq) and SLP of the evenOdd&&solid 4-pixel group (cvttps2dq, packed fade).
- vel PR 48 (145f887): vectorizeFloatMaps takes 32-bit integer maps on x86; ssa_induction.rotate promotes pure int header values (promoteHeaderValues). fills 4.9-5.1 -> 4.0-4.2 ms.
- vel PR 52: ssa_idioms.vectorizeWordLanes (4-lane i32/f32 store-group SLP) + 4x32 cvttps2dq/cvtdq2ps; polygon 3.8 -> 2.75 ms. Differential on release 722: graphics direct fills 1.43x, polygon 1.27x the original Silk (LLVM <=1.00).
- Scan loop `while (i+1 < right && area[at] == 0)` still has per-iteration pxor (float 0 not kept in a register) and a u32 zext mov.
- Dev loop: dump-hack compiler worktree (env SILK_DUMP_PREPARED=<fn substring> prints post-pipeline SSA to stderr; patch in compile_unit after prepareWithTables).

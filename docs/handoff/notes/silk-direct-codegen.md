---
name: Silk direct backend code quality
description: Read before profiling or speeding up silk direct-backend (x86) generated code
---
Dec 17. Verify before relying on it. More: silk-direct-loom-xbench.md, silk-direct-graphics.md, silk-direct-inline-records.md.

- vel PR 33 (def6b16): sret pointer marked exclusive + reach, so NRVO coalescing fires; narrowFlagParameters pass; IntToPtr/PtrToInt of an argument aliases its register; directSpeed inline threshold/loopBonus 200/200 (400 gave nothing more).
- Register model: GP pool is 6 caller-saved (rcx rdx rsi rdi r8 r9) + 6 callee-saved; rax/r10/r11 are emitter scratch. Linear-scan intervals have no holes. Callee-saved pushes in every prologue (shrink-wrap only for `shrinkLeafCand` early-return case in x86_frame/regalloc.silk).
- Profiling: callgrind works; PIE loads at 0x108000 under valgrind, subtract it before `nm -n` lookup. Direct binaries keep symbols (private fns as __silk_u_<hash>). No post-optimization SSA dump exists; a local hack printing `SsaText.format` after `prepareWithTables` in compile_unit prepareBody (env SILK_DUMP_PREPARED) is handy. Delete ~/.silk/cache and .silk-cache when switching compilers.
- Dev loop: `seed --stdlib stdlib --root compiler/src --backend=llvm -O2 -o build/release/silk compiler/src/main.silk` (~50 s incremental). Gates ~10 min total: bootstrap both, layer tests, stdlib, runtime.silk, silk-modules `silk task optimized all direct|llvm` (~5 min each). Never edit the silk checkout while gates run; work in a `git worktree`.
- PR 35 (release 709): fused float ==/!= branches with jp, f64 compare of fpext'd f32 narrowed to f32, omit FP with incoming stack args; fixed loadFloat into xmm0 not clearing em.lastXmm0Val. Coalesce.silk jump-edge coalescing now uses valReadsGpReg (fixed svg css_scan miscompile).
- Tried and dropped (no time gain): lifetime holes in GP allocator; block-local reload registers. Lesson: removing memory operands alone does not speed things up on these CPUs; instruction count tracks time.
- PR 38 (release 712): byval stack args up to 64 bytes copied with qword moves instead of rep movsb; SSA idiom `combineBigEndianPairs` (ssa_idioms.silk).
- Remaining fonts gap (direct vs LLVM): extra spill stores (arg spills in prologues of 9-12 arg fns LLVM inlines), reloads, struct copies/zeroing, reg moves. Cold-call save is limited to calls outside loops.
- Bisecting a direct miscompile to one function: scratch compiler with an env var hashing the emitted symbol (x86_emit/mod.silk emitPlanned has `symbol`) to toggle a feature per function; per-function RA dump after allocateRegs/coalesce in x86_frame/mod.silk planInto. Module entries build with `silk --root . --backend=direct -O3 --cache-dir D -o out file.silk`.

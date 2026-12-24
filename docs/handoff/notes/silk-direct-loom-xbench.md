---
name: Silk direct backend: Loom xbench wall gap
description: Read before speeding up silk direct codegen for Loom/xbench wall update and pan
---
Dec 17 evening (base silk release 716+). Verify before relying on it.

- Target: xbench wall update 1.2-1.3x the original Silk, pan 1.4-1.7x the original Silk on direct; LLVM at parity. Direct must reach ~1.46x LLVM time to be within 1.10x the original Silk.
- Build: silk-modules silkui/xbench targets silk-loom, silk-direct (update only; pan prints 0), assets from modules/silk-ui/xbench. Time: `python3 benchmarks/differential/suites/_xbench_drive.py <bin> wall` prints driver update/pan ms.
- Hot on direct: maxOverlapping, insertWithOrder (+ separate balance/refit; LLVM inlines both), App.paint (312-byte byval to Scene.submit), frameTracks, layout Tree.append (builds node temp then copies 960 bytes: needs construct-in-place). Pan: loom ui `reuse` (generic Ui mono instance) dominates; struct copies.
- vel PR 42 (release 717): ssa_memory tile gap pieces aligned; splitVectorSlots/scalarizeLaneAccesses/narrowSplitLoads/foldPackedPieces; byval stack args 64-512 bytes via movdqu; large callers inline tiny records. update ~5-8% faster.
- PR 43: any non-effect method of the defining module can make SSA inline records (was only explicit `inline`). PR 44 (719): ssa_memory.sinkSlotCopies past early exits. PR 45 (720): reserved outgoing arg area so functions omit FP (graphics fills 7.6 -> 5.15 ms). PR 46 (721): forwardParameterBranches. PR 47: ssa_inline callsAtMost budget, dead load drop, speculateBranches.
- Why balance/refit stay calls on direct: CostExceeded, refit cost 421 vs in-loop threshold 416, balance 651. Inline threshold 400/400 gave -5% instrs but +4.7% binary; not adopted.
- Generic mono instances compile in the importing unit: cross-module helpers only inline via native inline records.
- GPU suite: direct 0.93-1.02x the original Silk on all 5 rows: no GPU gap left. On Ubuntu 24.04 use `apt-get install -y mesa-vulkan-drivers` (Debian lavapipe.sh fails).
- silk-modules PR 291: fonts candidate() tests digest masks with && like the original Silk's SetDigest.mayHave.
- Fonts rows: LLVM without LTO is itself 1.55x the original Silk on code (ThinLTO beats the original Silk), so direct needs whole-program-like inlining there.
- PITFALL: benchmarks/differential reuses build/differential/<suite>/<backend>/ binaries if present. Delete those dirs after switching compilers.

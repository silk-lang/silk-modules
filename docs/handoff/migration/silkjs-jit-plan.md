# SilkJS JIT for Silk: state and plan (thread "Port SilkJS JIT and close perf gap", Dec 17)

## Where the time goes (React driver, current main, 4-core cloud box, process CPU)
- mount 1000: Silk LLVM 790 ms vs the original Silk 398. stream 200x200: Silk 849 vs the original Silk 338.
- Startup (parse + compile bundle, mount 1): Silk 142 ms vs the original Silk 94 (878M vs 393M instr).
  Lexer.next is called twice per token inside parens (skipParens 257K + advance 270K),
  ScopeInfo.build runs twice (parser declarationErrors + compileUnit, 37M each),
  Strings.intern/canonical 43M (value.silk, RegExp thread's area).
- Runtime: `tier` is 45% of instructions; ~10.2M ops per stream 100x60 run (the original Silk dispatches
  14.7M), ~120 tier instrs per op, of which ~30 are the dispatch head. Micro-tuning the
  tier is at diminishing returns; the plan is a JIT that covers general code.

## What exists (merged)
- PR 42: tier loop + leanCall/leanFrame. Mirror every opcode change of `instructions` in `tier`.
- PR 93: package silkjs_jit (the original Silk's SSA, passes, regalloc, x64 backend, compiled-entry ABI).
- PR 109: package silkjs_jit_front (translate.silk numeric-only translator; lib.silk Jit,
  install, hook). VM.jitHook/jitEntries; leanCall -> jitCall; deopt exits resume the tier
  (leanFrame `resume`, vm.resumeAt). Only installed by silkjs_jit_front's runner.

## Facts that make the general JIT feasible
- GC only runs between event-loop turns (silkjs_runtime Runtime.turn/collect), never while
  JS runs, so compiled code needs no GC maps and Retain/Release are no-ops.
- Backend ops usable without Silk object layout: GetKey (helper 122), Call (CallFast helper 32
  then EXIT_CALL + resume protocol), Truthy, Equals, Typeof, TypeofStr, GetVar/PutVar,
  GetScope/PutScope (non-inline), InstanceOf. x64_backend.supported() refuses GetField/PutField,
  element/length, inline callee ops (they read the original Silk layouts).

## Next steps
1. Translator: K_VALUE kind (boxed, Own.Borrowed/Imm), constants of every tag (ConstVal or
   Imm), Load/Store of any kind, Return of values, Truthy for FalseJump/TrueJump on values,
   Equals for ===/!== on values.
2. Helpers bound as export fns in silkjs_jit_front: GetKey -> fieldHints fast path then a
   side-effect-free readSlow subset (0 = deopt); CallFast -> run the call synchronously through
   leanCall/invokeAs (result in CALL_RESULT; nonzero on throw -> EXIT_CALL path).
3. Op coverage for React: Get/Method/Set (PutKey is refused by supported(): needs a store
   helper path), Call, Object/Array literals, closures, enclosing-scope loads (y != 0).
4. Install the Jit in silkjs_runtime (dependency direction: silkjs_runtime -> silkjs_jit_front)
   and in the React driver; measure with process CPU time over repeated runs.

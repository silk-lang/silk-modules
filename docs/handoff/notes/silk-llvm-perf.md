---
name: silk LLVM codegen performance
description: Read before LLVM backend perf work in silk: cross-unit imports, lifetime markers, try copies
---
Dec 17. Repros: ../migration/README.md lists the compiler perf repros from the CSS layout port.

- PR 39 (release 714): per-unit LLVM links at -O2/-O3 import small (<=400 words) external functions from other units as available_externally (`bitcode.crossUnitImports`, `Module.mergeFrom`). Not used for ThinLTO, Wasm, line info, or direct backend.
- Full LTO built the compiler in 695 s: not viable as default. ThinLTO uses clang/lld subprocesses, 110 s.
- PR 40 (release 715): `return .Ok(try f())` of the same Result type lowers as `return f()`; `var x = try f()` of the same type calls into the sret buffer (`SsaLowerer.sretLocal`).
- PR 41 (release 716): lifetime markers. Aggregate, drop-free block locals in label-free bodies get a fresh slot with SlotStart/SlotEnd (`ctx.scopeSlots`); ssa_llvm emits llvm.lifetime.start/end.p0; the silk inliner ends every callee slot at the continuation; x86 liveness extends marked slot intervals to every use of a slot-derived address. Also fixed: `[[attr]]` after a struct/enum without `;` was swallowed.
- PR 55 (release 730-283ac979ed48): `SsaLowerer.freshInit` builds call results and nested literals in place and zeroes only unwritten bytes; NRVO `returnsOnlyLocal`; crossUnitImports: always_inline bodies up to 16000 words, unit-local `silk_*` functions copied as internal, callees imported up to IMPORT_DEPTH=3. css_layout grid bench ~11% faster.
- Measuring css_layout: `silk --backend=llvm -O2 --root . -o out css_layout/harness/main.silk` (~30 s), then in layout/harness `node check.mjs bench --engine css_layout --cli out --fixtures <modules>/lib/css/modules/layout/tests/fixtures --only grid --iterations 10` (full set hits ENOBUFS).
- Temporaries live for the whole function today (`var q = view(&mk(4))` compiles and q is used later), so statement-end lifetime.end for temps is NOT safe. Lifetime markers need scope rules that match the borrow checker.

# Porting conventions for silkjs_jit

Source: silk-lang/modules branch `claude/project-thread-wbaz42`, `silkjs/modules/jit/src/*.silk`
(modules PR 2). Each `X.silk` becomes `X.vel` here with the same module name, the same public
names and the same comments, so a reader can diff a module against its Silk original.

- Imports are bare module names (`import asm_x64 { Assembler }`); the package root is this
  directory, as for `silkjs`.
- `List<T>` is `std.collections.vec.Vec<T>`. Vec has no `[]` operator: read with
  `v.asSlice()[i]`, write with `v.asMutSlice()[i]`. `length()` is `len()`.
- Silk's ambient allocator becomes explicit. A type that owns a Vec keeps an `AllocRef` (or only
  its Vecs do) and its constructor takes `a: AllocRef` as the first parameter:
  `Assembler.make(a)`, `Function.make(a, ...)`, `SplitInfo.none(a)`. Other method names and
  parameter orders stay as in Silk.
- `effect fn f() -> T ! OutOfMemoryError ? &mut Allocator` is `fn f() -> Result<T, AllocError>`;
  `run x` is `try x`. A Silk function returning `()` with errors returns `Result<bool, E>` and
  `.Ok(true)`, the repository's convention.
- Several errors (`! OutOfMemoryError | UnboundLabelError`) become one enum per module, named in
  that module (asm_x64 has `AsmError { OutOfMemory, UnboundLabel(usize) }` style). Say which in
  the module's header comment.
- `Intrinsic.trap(msg)` is `die(msg)` from `std.panic`.
- `e.value` of an enum is `@cast<u8>(e)` (declare such enums `: u8`); integer conversions are
  `@cast<T>(x)`; `usize.MAX` is `0xffffffffffffffff` written as a named const.
- `impl Copy for X {}` is dropped: plain structs without owned fields copy.
- Constants Silk takes from the engine (`js_compiled.SITE_CALL`, `js_atom_data.JS_ATOM_length`,
  `js_feedback.*`, `js_class_data.*`, opcode numbers) live in `engine_facts.vel` with Silk's
  values, so the engine-independent passes compile alone. The front end that reads Vel SilkJS
  bytecode rebinds them.
- Tests: each `*_tests.vel` module exposes `pub fn check(a: AllocRef) -> i32` returning 0 when
  every case passes and a distinct nonzero code naming the failing case otherwise. `tests.vel`
  calls them all. Tests that need the Silk engine (compiling JavaScript) are not ported here;
  list them at the top of the test module.
- Build and run: `vel --root silkjs_jit --backend=direct -O0 -o /tmp/jit-tests silkjs_jit/tests.vel`
  and the same with `--backend=llvm` (`vel task check silkjs_jit both` once wired in).
- Declare before use: a free function, const or enum used by an earlier item fails with
  C0070 "use of undeclared identifier" (methods are fine). Order helpers first, or
  forward-declare them (`fn f(x: u32) -> bool;`).
- Names the compiler takes: the prelude's `Exit<T, E>` hides a module's own `Exit`, so
  ssa's deoptimization exit struct is `DeoptExit`; `signed` and `owned` are keywords, so
  `ssa.signed` is `signedNumber` (avoid `owned` as a local name too).
- Silk `b"..."` byte strings become `"..."` (a `str` passes as `&[u8]`), and `&'static [u8]`
  fields and results become `str<'static>`. A slice's length is `.len` (a field), a Vec's
  `.len()`.
- ssa_verify's `! VerifyError | OutOfMemoryError` is `VerifyFailure { Broken(VerifyError),
  OutOfMemory }`; `VerifyError` keeps Silk's fields (`reason: str<'static>`).
- asm_x64 errors: instruction methods, `label`, `beginOutlined`/`endOutlined` return
  `Result<bool, AllocError>` (`label` gives `Result<Label, AllocError>`); `finish`,
  `finishPlaced`, `finishPlacedSplit` return `Result<_, AsmError>` with
  `pub enum AsmError { OutOfMemory, UnboundLabel(usize) }` (Silk's `UnboundLabelError { label }`);
  `asm_x64.allocated(r)` lifts a `Result<T, AllocError>` into `AsmError` for `try`. `Code.link` and
  `linkSplit` keep the single `LinkError` struct (`Result<bool, LinkError>`); code_memory keeps the
  single `MemoryError { code }` struct. `try` does not convert error types in Vel 687.
- Release 687 resolves top-level `fn`s and `const`s only after their declaration: declare a helper
  before its first use (methods inside one `impl` may come in any order).
- Silk names that are Vel keywords are renamed: `short` -> `isShort` (asm_x64 `Fixup`), and locals
  `signed`, `asm`, `as` take other names. Silk's `wrapping*` conversions are plain `@cast` (it
  truncates) and Vel's `+`/`-` wrap.

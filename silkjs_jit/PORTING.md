# Porting conventions for silkjs_jit

Source: silk-lang/modules branch `claude/project-thread-wbaz42`, `silkjs/modules/jit/src/*.silk`
(modules PR 2). Each `X.silk` becomes `X.silk` here with the same module name, the same public
names and the same comments, so a reader can diff a module against its Silk original.

- Imports are bare module names (`import asm_x64 { Assembler }`); the package root is this
  directory, as for `silkjs`.
- `List<T>` is `std.collections.vec.Vec<T>`. Vec has no `[]` operator: read with
  `v.asSlice()[i]`, write with `v.asMutSlice()[i]`. `length()` is `len()`.
- The original Silk's ambient allocator becomes explicit. A type that owns a Vec keeps an `AllocRef` (or only
  its Vecs do) and its constructor takes `a: AllocRef` as the first parameter:
  `Assembler.make(a)`, `Function.make(a, ...)`, `SplitInfo.none(a)`. Other method names and
  parameter orders stay as in the original Silk.
- `effect fn f() -> T ! OutOfMemoryError ? &mut Allocator` is `fn f() -> Result<T, AllocError>`;
  `run x` is `try x`. An original Silk function returning `()` with errors returns `Result<bool, E>` and
  `.Ok(true)`, the repository's convention.
- Several errors (`! OutOfMemoryError | UnboundLabelError`) become one enum per module, named in
  that module (asm_x64 has `AsmError { OutOfMemory, UnboundLabel(usize) }` style). Say which in
  the module's header comment.
- `Intrinsic.trap(msg)` is `die(msg)` from `std.panic`.
- `e.value` of an enum is `@cast<u8>(e)` (declare such enums `: u8`); integer conversions are
  `@cast<T>(x)`; `usize.MAX` is `0xffffffffffffffff` written as a named const.
- `impl Copy for X {}` is dropped: plain structs without owned fields copy.
- Constants the original Silk takes from the engine (`js_compiled.SITE_CALL`, `js_atom_data.JS_ATOM_length`,
  `js_feedback.*`, `js_class_data.*`, opcode numbers) live in `engine_facts.silk` with the original Silk's
  values, so the engine-independent passes compile alone. The front end that reads Silk SilkJS
  bytecode rebinds them.
- Tests: each `*_tests.silk` module exposes `pub fn check(a: AllocRef) -> i32` returning 0 when
  every case passes and a distinct nonzero code naming the failing case otherwise. `tests.silk`
  calls them all. Tests that need the original Silk engine (compiling JavaScript) are not ported here;
  list them at the top of the test module.
- Build and run: `silk --root silkjs_jit --backend=direct -O0 -o /tmp/jit-tests silkjs_jit/tests.silk`
  and the same with `--backend=llvm` (`silk task check silkjs_jit both` once wired in).
- Declare before use: a free function, const or enum used by an earlier item fails with
  C0070 "use of undeclared identifier" (methods are fine). Order helpers first, or
  forward-declare them (`fn f(x: u32) -> bool`).
- Names the compiler takes: the prelude's `Exit<T, E>` hides a module's own `Exit`, so
  ssa's deoptimization exit struct is `DeoptExit`; `signed` and `owned` are keywords, so
  `ssa.signed` is `signedNumber` (avoid `owned` as a local name too).
- The original Silk `b"..."` byte strings become `"..."` (a `str` passes as `&[u8]`), and `&'static [u8]`
  fields and results become `str<'static>`. A slice's length is `.len` (a field), a Vec's
  `.len()`.
- ssa_verify's `! VerifyError | OutOfMemoryError` is `VerifyFailure { Broken(VerifyError),
  OutOfMemory }`; `VerifyError` keeps the original Silk's fields (`reason: str<'static>`).
- asm_x64 errors: instruction methods, `label`, `beginOutlined`/`endOutlined` return
  `Result<bool, AllocError>` (`label` gives `Result<Label, AllocError>`); `finish`,
  `finishPlaced`, `finishPlacedSplit` return `Result<_, AsmError>` with
  `pub enum AsmError { OutOfMemory, UnboundLabel(usize) }` (the original Silk's `UnboundLabelError { label }`);
  `asm_x64.allocated(r)` lifts a `Result<T, AllocError>` into `AsmError` for `try`. `Code.link` and
  `linkSplit` keep the single `LinkError` struct (`Result<bool, LinkError>`); code_memory keeps the
  single `MemoryError { code }` struct. `try` does not convert error types in Silk 687.
- Release 687 resolves top-level `fn`s and `const`s only after their declaration: declare a helper
  before its first use (methods inside one `impl` may come in any order).
- The original Silk names that are Silk keywords are renamed: `short` -> `isShort` (asm_x64 `Fixup`), and locals
  `signed`, `asm`, `as` take other names. The original Silk's `wrapping*` conversions are plain `@cast` (it
  truncates) and Silk's `+`/`-` wrap.
- ssa_translate.silk is the translator's interface only (FunctionInput, CallTarget, ConstructTarget,
  SiteShape, RecordSlot, NumberConstant, Refusal, LoopRegion, the FIELD_/CONSTANT_/CLOSURE_/
  CONSTRUCT_PLAN_/RCONST_/RECIPE_/SLOT_ constants, unseenRead, shuffleOf); the original Silk bytecode
  translator is not ported. `FunctionInput.make(a)` (an empty input) is a Silk addition.
  `CallTarget.owned` is `ownedBits` (`owned` is a keyword). Two structs that hold each other
  (FunctionInput's `Vec<CallTarget>`, CallTarget's FunctionInput) need a forward declaration
  (`pub owned struct CallTarget;`): in 687 a `Vec<T>` field whose T is declared later breaks
  every later `Vec<T>.new(a)`.
- The original Silk passes returning `()` with errors (`ssa_ownership.optimize`, `simplify`, `dropParams`)
  return `Result<bool, AllocError>`; passes returning `bool` with errors (`borrowReads`,
  `borrowFields`, `commonValues`, `fixSlots`, `threadConditions`) return `Result<bool, AllocError>`
  with the original Silk's answer. `ssa_shapes.analyze`/`analyzeSites` give `Result<Shapes, AllocError>`;
  `Shapes.none(a)`; `ssa_ownership.Forward.make(f)` allocates from `f.a`.
- Locals named like integer types (`i0`, `u1`, ...) are types in Silk: rename them. Write
  through a pointer parameter as `*p = x` (the original Silk `p.* = x`). The borrow checker rejects
  `v.asMutSlice()[i] = v.asSlice()[i] | x`: read into a local first.
- Opcode numbers the passes need (`ssa_translate.shuffleOf`) are in engine_facts with the original Silk's
  values (js_opcode_data `OP_*`); `op` does not work as an import alias (`as opcodes`).
- x64_regalloc: `Allocation.register` is `registerOf` (`register` and `double` are keywords;
  locals named `double` are `isDouble`). `allocate(f)`, `allocateIn`, `useCounts`, `shortcuts`
  take their allocator from `f.a`; `noShortcuts(a)`. Emitters (getI32, putF64, ...) return
  `Result<bool, AllocError>`. `sumFunction(a)` lives in x64_test_functions.silk.
- value_layout targets the Silk engine's 16-byte `Value` (tag u8 @0, id u32 @4, number f64 @8),
  not the original Silk's NaN-boxed word; its header lists every changed meaning. Kinds are
  `value_layout.ValueKind` (the original Silk's js_value.ValueKind, the original Silk tag numbers via engineTag). A value
  in registers is `first` (id | tag << 32) and `second` (the number's bits): loadValue,
  storeValue, boxWords, immediateFirst, objectWords, testKindIn, jumpIfKindIn and
  jumpUnlessKindIn take `second` after `first`. int32At/int32In die (an Int is a double): use
  loadInt32/int32FromIn. Int/Float64/BigInt tests and Int writes clobber xmm1 (INT_TEST_XMM).
- `silk --root silkjs_jit` cannot import the silkjs package (dependencies resolve only in package
  mode), so value_layout_tests checks a field-for-field mirror of value.silk's `Value`.
- x64_backend imports x64_exits, so x64_exits cannot import x64_backend (V0005 cyclic import):
  `x64_exits.emit(Context { a, places, constantKnown, constantValues, exitLabels, records,
  inputs, frame }, function)` takes what it read of the original Silk's Emitter. x64_lower keeps only what
  follows translation: `tooShort(code, allowCalls, header)` and `lowerTranslated(ssa, input,
  stress, allowCalls, header, doubleSites, deoptCount, passes, dump) -> Result<Lowered, AsmError>`
  (the original Silk's Cost becomes its `passes` and `dump`); `Lowered { Code(LoweredFunction), Refused(Refusal) }`.
- Backend tests run lowered code through x64_test_functions (compile, publish, enter, Cell):
  publish binds helper symbols to `export fn`s (`@cast<usize>(f)`), e.g. EXIT_STATE to
  silkjsJitTestExitState; a Value is two u64 words (tag | id << 32, number bits).

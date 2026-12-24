# Porting css-layout from the original Silk to Silk

This is the checklist for porting one upstream file. Read it once, then use it as a reference.
Upstream is `modules/lib/css/modules/layout/src` and `modules/lib/css/modules/properties/src`.
The plan of target modules is in `/home/user/port/plan/slices`.

## 1. Workflow for one file

1. Check the plan. Port the slice `plan/slices/<module>.silk` when one exists, not the upstream
   file. Every module it imports must already be ported.
2. Translate it:
   `python3 /home/user/port/silk_to_silk.py plan/slices/<m>.silk --upstream <upstream>/<file>.silk -o css_layout/<m>.silk`
   For a file with no slice, leave out `--upstream` and pass the upstream file.
3. Format it: `silk fmt css_layout/<m>.silk`.
4. Compile it alone, from the repository root: `silk -c --root . -o /tmp/c.o css_layout/<m>.silk`.
   Modules import each other by their full path (`import css_layout.style { .. }`), so that
   modules of the repository root (silkui) can import `css_layout` in a direct-file build;
   a translated file's imports get the `css_layout.` prefix (`a one-line rewrite of the import heads).
   Fix the errors by hand with the rules below. Silk reports one phase at a time, so a clean
   phase can show new errors. Repeat until it compiles.
5. Read the diff against upstream for the hazards in section 8 (precedence, floats, `length`).
   The compiler does not catch them.
6. Port the upstream tests of the module (section 11), then run the suite on both backends.
7. Commit the module and its tests together.

If you see an error that cannot be right, run `rm -rf .silk-cache` and build again.

## 2. Syntax table

| Original Silk | Silk |
| --- | --- |
| `let x = e` / `let mut x = e` | `var x = e` |
| `let x: T = e` | `var x: T = e` |
| statements end at a newline | end a complete statement at a newline, before `}` or at EOF. Keep both separators in classic `for` headers |
| `if c { }` / `while c { }` | `if (c) { }` / `while (c) { }` |
| `if c { a } else { b }` as a value | `(c) ? a : b` |
| `T { a: x, b: y }` | `T { .a = x, .b = y }` |
| `[f32; 8]` (type) | `[8]f32` |
| `[0.0; 8]` (value) | `{0.0f, 0.0f, ...}` written out |
| `[a, b]` (array value) | `{a, b}`, with a typed binding: `var v: [2]f32 = {a, b}` |
| `&array` lent as a slice | `array[..]` |
| `&[a, b]` slice of temporaries | a typed local array, then `values[..]` |
| `&[]` empty slice | `var empty: &[T] = { .ptr = nullptr, .len = 0 }` |
| `&[a, b]` as an argument | `[2]T{a, b}[..]` (a typed array temporary, sliced); `[0]T{}[..]` is empty |
| `Pointer.borrow<T>(p)` | `unsafe { &*@cast<*const T>(p) }`; a slice from a raw pointer: `var s: &mut [T] = { .ptr = p, .len = n }` |
| `tuple Shaped(Rect, usize)` | `struct Shaped { _0: Rect, _1: usize }`, `x.0` is `x._0` (engine_tests) |
| `"\u{5d0}"` | `"\u05d0"`, `"\U0001f600"` past U+FFFF (the translator); both are UTF-8 |
| `type Size = Size2<f32>` | `type Size = Size2<f32>` |
| `enum(u8) Kind { .. }` | `enum Kind : u8 { .. }` |
| `enum Kind { A, B }` whose size shows (a struct size a test asserts) | `enum Kind : u8 { .. }`: the original Silk lays out a field-less enum in one byte, Silk in four |
| `union U { A { x: T }, B }` | `enum U { A { x: T }, B }` |
| `impl Copy for T {}` | delete it (plain structs copy) |
| `x.length` on a slice | `x.len` |
| `x.length` on a local array | `x[..].len` (an array has no `.len`) |
| `list.length()` | `list.length()` (unchanged) |
| `u32.toF32(x)`, `usize.toU64(x)`, `f64.toF32(x)` (exact or never traps) | `@cast<f32>(x)`, `@cast<u64>(x)` |
| `f32.toU32(x)`, `usize.toU32(x)` (can fail) | `f32ToU32(x)`, `usizeToU32(x)` from `num.silk` (they trap) |
| `u64.wrappingMultiply(a, b)`, `u64.bitXor(a, b)` | `(a * b)`, `(a ^ b)` (unsigned arithmetic wraps in Silk) |
| `u64.shiftRight(a, n)` | `(a >> n)` |
| `f32.max(a, b)`, `f32.floor(x)` | `f32Max(a, b)`, `f32Floor(x)` from `num.silk` |
| `usize.MAX`, `f32.INFINITY` | `USIZE_MAX`, `f32Infinity()` from `num.silk` |
| `drop x` | `_ = x` |
| `x.* = v` | `*x = v` |
| `@inlineAlways` / `@inlineNever` | `[[gnu::always_inline]]` / `[[gnu::noinline]]` |
| `@optimizeSize` | a comment; Silk has no equivalent (`[[gnu::minsize]]` parses and is ignored) |
| `@inline` (a hint) | `inline fn` (`pub inline fn`); a prototype stays a plain `fn f(..)` |
| `string<'static>` | `str<'static>` |
| `Intrinsic.replace(place, v)` | `replace(&mut place, v)` from `std.mem.ops` |
| `Slice.view(s, offset, n)` | `sliceView(s, offset, n)` from `support.silk` (traps like the original Silk) |
| `String.slice(s, offset, n)`, `String.isCharBoundary(s, i)` | unchanged: `support.silk` ports them (they trap like the original Silk) |
| `Intrinsic.layoutOf<T>().bytes` | `Type.sizeOf<T>()` |
| `Reflect` field loops | `static for (f in Type.fields<T>()) { .. &Type.field(self, f) .. }` |
| `Kind.value(x)` (enum discriminant) | `@cast<u32>(x)`, at the width the caller converts to |
| `Reflect.enumFromValue<E, u8>(v)` | trap unless `@cast<usize>(v) < Type.variantCount<E>()`, then `@cast<E>(v)` |
| `@cold` | `[[gnu::cold]]` (the translator writes it) |
| `Pointer.borrowMany(value, Pointer.fromRef(value), 1)` | `var items: &[T] = { .ptr = @cast<*const T>(value), .len = 1 }` |
| `*mut T` (type) | `*T`; Silk spells only `*T` and `*const T` (the translator rewrites it). In a generic body `*mut` fails only at instantiation, as parse errors at the caller |
| `Pointer.fromRef(x)`, `Pointer.fromMutRef<T>(&mut x)` | `@cast<*const T>(x)`, `@cast<*T>(&mut x)` |
| `Intrinsic.pointerReinterpret<*const A, *const u8>(p)` | `@cast<*const u8>(p)` |

A slice header line `// pub import m { A, B }` is a re-export: write it as `pub import m { A, B }`
and drop `A` and `B` from the plain import of `m`, or V0008 reports a duplicate binding.

`import inline_text as TextFlow` with calls `TextFlow.length(..)` stays as it is: Silk has module
aliases. With `--upstream` the translator copies the alias import into the slice.

Names that are C keywords or Silk type names cannot be identifiers: `auto`, `float`, `default`,
`case`, `switch`, `register`, `union`, `owned`, `i2`, `u3` and the like. Add `_`: `auto_()`, `float_`.
`owned` fails with a bare "unexpected token" at the use.

## 3. Error scheme

There is one error type, `LayoutError` in `errors.silk`. It has one variant per upstream error
struct: `OutOfMemory`, `Text(TextError)`, `Fragmentation(FragmentationError)`, `Grid`,
`InvalidBox(InvalidBox)`, `InvalidNode(InvalidNode)` and `Assertion(AssertionError)`.

- The structs live in `errors.silk`. A module that declared one upstream re-exports it:
  `pub import errors { TextError }`.
- `fail FragmentationError { frame: 0, message: "..." }` becomes
  `return .Err(LayoutError.Fragmentation(FragmentationError { .frame = 0, .message = "..." }))`.
- A std `AllocError` result converts with `oom()` from `errors.silk`.
- `Effect.catch<E>` of one error becomes a `match` that handles that variant and returns every
  other one with `return .Err(failure)`. The translator writes this for the common test form.
- To add an error struct: add the struct, a variant and a `Debug` arm to `errors.silk`.

## 4. Allocator scheme

The original Silk passes the allocator as a hidden effect. Silk passes it as an explicit `alloc: AllocRef`.

- `effect fn f(a: A) -> T ! E ? &mut Allocator` becomes
  `fn f(alloc: AllocRef, a: A) -> Result<T, LayoutError>`.
- For a method, `alloc` comes right after the receiver: `fn add(self: &mut Self, alloc: AllocRef, ..)`.
- `run g(x)` becomes `try g(alloc, x)`. `drop run g(x)` becomes `_ = try g(alloc, x)`.
  In a chain the effect call is the last one: `run t.changes().log(x)` becomes
  `try t.changes().log(alloc, x)`.
- A function that returned `()` returns `Result<Unit, LayoutError>` and ends with `return .Ok({})`.
- An effect function that does not allocate but can fail keeps no `alloc` and returns `Result`.
- `List<T>` (`list.silk`) is a port of the original Silk list. Growing methods take `alloc`
  (`append`, `reserve`, `reserveExact`, `appendSlice`, `insert`, ...). The list remembers the
  allocator of its storage and frees through it when dropped. The growth policy is the original Silk's:
  4 elements, then doubling. `clear`, `truncate`, `pop` and reads take no allocator.
- `RawBuffer<T>` (`raw_buffer.silk`) replaces the original Silk intrinsic raw buffer. It frees its storage on drop.
- Assigning a new value to an owned field drops the old one, as in the original Silk.
- A test makes its own allocator:
  `var allocator = makeSystemAllocator()` followed by `var alloc = AllocRef.from(&mut allocator)`.
  `Effect.provideMut<Allocator>(&mut x)` pipes disappear.

The scheme is tested in `scheme_tests.silk`: a generic bounded by two interfaces, a struct that
owns several lists, a struct with two lifetimes, an error through three calls, and `drop run`.

## 5. Generics and interfaces

- Bounds keep their original Silk spelling: `fn f<M: Measure + TextMeasure>(m: &M)`.
- Forward references between generics need no prototype. Silk resolves the names in a generic
  body where the generic is instantiated, so a generic may call any function of its module,
  generic or not, defined later. Only a non-generic caller needs its callee declared first.
  The translator moves a generic above its first non-generic caller and nowhere else; `core`
  (about 10,000 upstream lines of mutually recursive generics) keeps the upstream order and has
  no prototypes for its generics.
- A generic struct with bounds (`struct ParallelBatch<M: Measure + TextMeasure>`) whose impl
  has a method with type parameters of its own fails at instantiation with V0039
  (`bounded_struct_generic_method`). Drop the bounds from the struct and its impl; the methods
  keep theirs.
- An impl receiver named other than `self` (`provider: &mut Self`) becomes `self`, and an
  impl of `Measure` or `TextMeasure` gets the default methods it leaves out written out. The
  translator does both (`IMPL_DEFAULTS`).
- Interfaces have no default methods. Every impl writes the method out. The translator turns a
  default body into a declaration and a comment; copy the body into each impl.
- Interfaces cannot declare effect methods.
- There are no bounded generic impls (`impl<T: Equal> Equal for X<T>` is V0028). Write one impl
  per concrete type: `impl Equal for Size2<f32>`.
- A public generic function cannot use a private item (V0029). Make the helper `pub`.
  This applies to helpers called from generic impls too.
- `support.silk` replaces the original Silk stdlib types css-layout uses: `Point2`, `Size2`, `Insets`,
  `Corners`, `Rgba` (generic, with the `f32` methods), `Equal`, `Hash.combine`, `String`,
  `trap` and `sliceView`.
- Style equality uses `static for` over the fields and calls `equals` on each.

## 6. Lifetimes and borrows

- `'_` does not exist. Leave the lifetime out: `TextContext` instead of `TextContext<'_, '_>`,
  `BoxTree<S>` instead of `BoxTree<'_, S>` (the translator does both).
- Named lifetimes keep their original Silk form: `struct Pass<'pass, 'source>`.
- `f(self, self.x)` is a two-phase borrow, which Silk rejects (V0071). Read the value first:
  `var x = self.x` followed by `f(self, x)`. The same holds for `self.list.grow(alloc, self.next())`.
- A reference parameter is lent again as itself. The original Silk `g(&input)` with `input: &Input` becomes
  `g(input)`. The original Silk `&mut out` with `out: &mut T` becomes `out`.
- `match &self.opt` binds a reference in Silk. For an `Option<&T>` field, match by value:
  `match self.rects { .Some(value) => value[i], .None => .. }`.
- `var r = s.arrayField` through a shared reference gives a const local. Write the type:
  `var r: [8]f32 = s.arrayField` (compiler-bugs/inferred_local_keeps_const).
- The original Silk `drop pass` ends the borrows a `LayoutPass` holds of `output`. In Silk put the pass in a
  block `{ .. }`; what is used after it is declared before the block and assigned inside. A
  relayout loop that returns after `drop pass` breaks out of the loop to the block's end instead
  (engine `compute`, fragment_flow `computeFragmented`). `tools/scope_pass.py` writes the block
  for the test form and lists the bindings that leak out of it.
- A value with a lifetime returned by a function that takes `&mut output` keeps `output`
  borrowed (V0071; same class as `pop_keeps_lifetime_receiver_borrowed`). Give the function an
  out parameter instead: `takePreparedInto(alloc, output, id, &mut slot)`,
  `normalizeInto(.., &mut out)` (inline_layout, inline_text).
- Swapping what two `&mut` locals point at is V0084: swap their contents, `swap(a, b)`
  (std.mem.ops), which has the same effect when the locals are not read through again.

## 7. Option, Result and match

- `Option<T>.Some { value: x }` is `.Some(x)`; `Option<T>.None` is `.None`.
- `Result` constructors are `.Ok(x)` and `.Err(e)`. The unit value is `{}`: `.Ok({})`.
- Match arms end with `,`: `.Some(v) => v, .None => 0,`.
- A block arm yields its final expression. Use `_ = expr` to discard the value of a final call.
- The original Silk `return Intrinsic.trap(msg)` (a `never` value) becomes `trap(msg)` followed on the next line by `unsafe { @unreachable() }`;
  the translator writes it. An arm `None => Intrinsic.trap(..)` that yields a reference becomes a
  statement `match` with `return` in the other arm, then the trap (`ContributionMemos.ensure`).
- `if let .Some(v) = e { .. }` with no `else` becomes `match e { .Some(v) => { .. }, _ => {}, }`
  (the translator writes it). `opt.isNone()` does not exist: match on the option.
  `opt.unwrapOr(d)` neither: `match opt { .Some(value) => value, .None => d }`
  (`tools/unwrap_or.py`). Two such matches joined by `&&` go into locals first (see
  `fmt_match_and_match` in section 14).
- `match &x` and `match &x.cursor` on an enum with struct-like variants bind references.
  Match by value: `match state.cursor { .Grid { row, .. } => .. }` (FlowCursor).
- `Effect.result(f(..))` is the call itself: `f(..)` returns the `Result`. No `try`.
- `return v` of a plain value in a function that returns `Result` or `Option` compiles and the
  caller gets a garbage `.Err` or `.None` (`return_plain_value_into_result`). Write
  `return .Ok(v)`. `tools/retscan.py` lists the plain returns of such functions; a call or an
  `Option` local is fine.
- A `&mut` local cannot be pointed elsewhere (V0084): `let mut seen = &mut s.a; if c { seen = &mut s.b }`
  becomes `var seen = c ? &mut s.b : &mut s.a`.
- `unsafe { @unreachable() }` cannot be an arm value (V0022). Return from the arm, or put the
  `match` in statement form and call `trap` after it.
- There is no `()` type; use `Unit`.
- Comparing two references with `==` compares addresses. Use `a.equals(b)`. The translator
  rewrites `&a == &b` but not `a == b` on two reference parameters (`classify` in source.silk).

## 8. Numbers and floats

- The original Silk binds `&`, `|`, `^` tighter than comparisons; Silk looser. The translator parenthesizes
  the bitwise side. Before it was fixed, two lifetimes on one line (`<'a, 'b>`) read as a char
  literal and hid every comparison after them, so `core` had 28 sites like
  `inherited & 1 == 0` and `engine_base` one. `tools/fix_precedence.py <m>.silk` lists the
  sites of a ported module, `--write` fixes them.

- C rules apply to mixed arithmetic. `x + 1.0` with `x: f32` is computed in `f64`. Every
  `f32` literal needs the `f` suffix: `1.0f`, `0.5f`, `1.0e30f`. The translator adds it when the
  file has no `f64`.
- Precedence differs. The original Silk binds `&`, `^` and `|` tighter than comparisons; C and Silk bind them
  looser. The original Silk `flags & BIT != 0` must become `(flags & BIT) != 0`. Silk gives no warning. The
  translator adds the parentheses; check any expression you write by hand.
- The original Silk integer `+`, `-` and `*` trap on overflow by default. Silk wraps. A ported program gives
  the same result whenever the original Silk would not have trapped. The `wrapping*` functions map to plain
  operators.
- Exact conversions are `@cast<T>(x)`. Conversions that can lose a value use the trapping
  functions of `num.silk`, so a bad value traps as it does in the original Silk.
- `num.silk` follows the original Silk definitions of `min`, `max`, `abs`, `floor`, `ceil`, `round`,
  `trunc` and `sqrt`: NaN propagates through `min` and `max`, and `round` rounds half away from
  zero (`floatFunctionsFollowSilk` tests this). Do not use C library functions instead.
- A decimal literal above `i64` needs a suffix: `9223372036854775808u64`.
- An unsuffixed integer literal is a C `int`. `1 << n` is an `int` shift even when `n` is
  `u64`; write `1u64 << n`. The translator suffixes the left literal of `u64.shiftLeft(1, n)`
  and the other typed operators.
- Keep the upstream operation order. Do not fold constants or reorder sums.
- A struct field named `length` stays `length`. The translator writes `.len` for every
  `.length` except `self.length` in a file that declares such a field. A compile error C0070
  on `.len` shows the remaining cases; change those back to `.length`.

## 9. Stdlib name map

| Original Silk | Silk |
| --- | --- |
| `silk.collections.list { List }` | `list { List }` |
| `silk.mem.allocator { Allocator, OutOfMemoryError }` | `std.mem.allocator { AllocRef }` and `errors { LayoutError, Unit }` |
| `silk.mem.raw_buffer { RawBuffer }` | `raw_buffer { RawBuffer }` |
| `silk.collections.slice { Slice }` | `support { sliceView }` |
| `silk.geometry.point/size/insets/corners` | `support { Point2, Size2, Insets, Corners }` |
| `silk.color.rgba` | `support { Rgba }` |
| `silk.core.equal { Equal }` | `support { Equal }` |
| `silk.collections.hash { Hash }` | `support { Hash }` |
| `silk.text.string { String }` | `support { String }` |
| `silk.mem.box { Box }` | `support { Box }`: `Box<T>.make(alloc, v)`, `get()[0]`, `getMut()[0]`, `into()` |
| `silk.text.format { Debug }` | `std.fmt { Debug }` |
| `silk.testing.testing { Testing }` | `testing { expect, Runner }` |
| `silk.num.*`, `silk.core.option`, `silk.core.ownership`, `silk.core.effect` | nothing, or `num { .. }` |
| `Intrinsic.trap(msg)` | `trap(msg)` from `support` |
| `Intrinsic.replace` | `std.mem.ops { replace }` |
| `Pointer.*` | raw pointers by hand, inside `unsafe` |
| `List.sort` | `try list.sort(alloc)`: the original Silk's stable merge sort (runs of 24, then merges), on `<` of `T` |

## 10. Module names, the DAG and the split rule

- The module graph is a strict DAG. A module may import only modules below it.
- Where the plan splits an upstream file, the lower part is `<file>_base.silk` and the upper
  part keeps the name. Today: `geometry_base` (the `Layout` types), `tree_base` (`NO_NODE`,
  `Measurement`, the stats), `inline_layout_base` (InlineScratch and its lists) and the others the
  plan lists. The recursive layout functions go in `core.silk`.
- `layout_cache_types` holds LayoutCache and the grid memo types of grid_scratch.silk. Its slice
  comes from two files: pass `--upstream` a file of both files' `import` lines, then delete the
  imports of `grid_scratch { GridMemos }` and `layout_cache { LayoutCache }` it gains.
- `/home/user/port/tools/pubapply.py <m>` makes pub what modules.json lists for `<m>` under
  `pubItems` and `pubFields`, with a split note; `pubcheck.py <m>..` lists what is still private.
  `pubfix.py <m>.silk` makes pub the private items V0029 names. The lists miss some fields
  (`FinalResult.request` and the other fields LayoutCache writes).
- Callers keep importing the upstream module name. With `--module-root` (by default the
  directory of `-o`), the translator routes each imported name to `<m>_base` when that file
  declares it. It also routes a name the plan moved to another module (`grid_scratch { GridMemos }` to
  `layout_cache_types`) when that module is ported.
- A field that upstream keeps private but that the upper half reads must be `pub` in the base
  module. Mark it with the comment used in `geometry_base.silk`.
- `/home/user/port/tools/pubgen.py <m>.silk` makes pub every private function and method that a
  generic of the module reaches (the C0070 / V0014 at `1:1` of an instantiating module, see
  section 14). `mono2.py <m>.silk` is `mono.py` that also replaces the `M: Measure` parameter by
  `EmptyMeasure` (fixture_source.silk). `hoist_consts.py <m>.silk` moves the constants first.
- `modules.json` can miss a type that the upper half reaches only through a `pub` field, and that
  type's fields: `FlexMemos.entries` is a `List<FlexMemo>` and core reads `entries[i].item`, so
  `FlexMemo` and `FlexMemo.item` are `pub` too. V0011 catches the type, not its fields.
- File names are the upstream file names in snake case. Test files end in `_tests.silk`.
- Merging upstream files into one module (`core`) makes names clash (C0071, V0008). Import the
  lower module under an alias and call through it (`import grid_contributions as Contributions`,
  `Contributions.probe(..)`), rename a member on import (`import flex_base { Item as FlexItem }`,
  `import style { BoxSizing as BoxSizingKind }`), and rename a clashing function of the merged
  module itself with a comment (`collect` of inline is `collectInline`, of grid_subgrid_sizing
  `collectSubgrid`). Calls into a merged file through its old alias become local calls.

## 11. Tests

- An original Silk `test effect fn name()` becomes `fn name() -> Result<Unit, LayoutError>` that ends with
  `return .Ok({})`.
- `run Testing.expect(c, "msg")` becomes `try expect(c, "msg")`.
- Each test file ends with `pub fn run<File>(runner: &mut Runner)` that calls
  `runner.check("name", name())` for every test. The translator writes it.
- Add the runner to `tests.silk`.
- Translate a test file with `--module-root css_layout` so that names moved to `_base` modules
  import from there. Its package's effect functions that take no allocator are found in the
  upstream directory, so `run tree.remove(c)` gets no `alloc`.
- An untyped array binding needs its type: `var pages: [2]Rect = { .. }`
  (`tools/array_bindings.py` guesses it from the first element), and its length is `pages[..].len`.
- A test that needs a module that is not ported yet is left out, and listed in the commit
  message. Do not stub it.
- Until `tree` is ported, `fixture_tests.silk` runs and instantiates the `LayoutSource` generics
  over `FixtureSource` (fixture_source.silk, a minimal source). Add each new public generic to it:
  a call in a function that is not run is enough for the compiler to check the body.

## 12. Build and test commands

From the repository root, after `source /home/user/env.sh`:

- `silk task check css_layout direct` and `silk task check css_layout llvm` build and run the tests.
- `silk task optimized css_layout direct` and `silk task optimized css_layout llvm` do the same
  with optimization.
- `silk fmt --check css_layout/` checks the formatting.

From the repository root (`css_layout/mod.silk` is the package surface, `import css_layout`):

- `silk -c --root . -o /tmp/c.o css_layout/<m>.silk` compiles one module.
- `silk --backend=llvm -O3 --root . -o /tmp/t css_layout/tests.silk && /tmp/t` runs the suite by hand.
- `silk --root . --backend=llvm -O2 -o build/css-layout-harness css_layout/harness/main.silk` builds
  the harness.

## 13. Running the translator

- `python3 silk_to_silk.py --self-test` checks the translator.
- `python3 silk_to_silk.py <in>.silk -o <out>.silk` translates one file and prints a checklist of
  the forms it could not rewrite. `--upstream` prepares a plan slice. `--module-root` sets the
  directory for `_base` routing. `--dry-run` prints the checklist only.
- A line that starts with `|`, `&` or `^` continues the expression above it, as in the original Silk.
- What remains by hand, by frequency: `.length` fields of imported structs, slice literals of
  temporaries (`&[a, b]`, `&[]`), untyped array bindings, `Pointer` code, private helpers of
  public generics (V0029), and `Effect` pipelines other than map then catch.
- Tools in `/home/user/port/tools`: `mono3.py` (mono2 that also fixes two-lifetime
  `FixtureSource` parameters, local generic structs and prototypes, for modules like `core`),
  `mono_check.py <m>.silk` (mono3, compile, errors at their lines in `<m>.silk`), `pubfields.py
  <m>.silk Struct,.. [reader]` (fields `pub` with a split note), `scope_pass.py`, `unwrap_or.py`,
  `array_bindings.py`, `fix_precedence.py`, `retscan.py`, `deref.py <m>.silk fn:a,b` (`&mut a`
  to `a` for reference locals of one function).
- After `match move x { .Some(value) => value, .. }` the translator can write the arm as
  `{ value }`; write `.Some(value) => value,` (positioned `absoluteBatched`).

## 14. Compiler surprises

Each has a minimal repro in `/home/user/port/compiler-bugs` or is shown here.

- Diagnostics inside a generic from an imported module lose their location. A borrow error shows
  `<unknown>:1:1` and V0022 points at the caller (`imported_generic_location`).
- `var x = s.arrayField` through `&S` makes `x` const, although `x` is a copy. Struct and scalar
  fields do not (`inferred_local_keeps_const`).
- Bitwise operators bind looser than `==` with no warning: `f & 1 != 0` is `f & (1 != 0)`.
- `f32 + 1.0` is an `f64` addition.
- Items must be declared before use. Free functions need a prototype `fn f(..) -> T` when used
  earlier; the translator adds them. A function with type parameters cannot have a prototype
  (V0028 "generic declaration is not allowed in this context"), except one with lifetime
  parameters only. It needs none when its callers are generic too (section 5); the translator
  moves it above its first non-generic caller.
- `unsafe { a + b }` cannot hold a brace literal: `unsafe { { .ptr = p } }` does not parse.
  Bind the pointer first: `var start = unsafe { p + n }` followed by `var s: &[T] = { .ptr = start, .len = n }`.
- A call cannot end with a trailing comma (V0099).
- Interfaces have no default methods and no effect methods. Generic impls cannot have bounds.
- `var x = e` copies an array; it does not alias it, even when the type is not written.
- The body of a generic function is checked only where it is instantiated. Compiling a module
  alone says nothing about its `LayoutSource` generics. `fixture_tests.silk` instantiates them over
  `FixtureSource` (fixture_source.silk); add a call there for each new generic entry point. To get
  locations for its errors, `python3 /home/user/port/tools/mono.py <m>.silk` writes a copy
  `zz_mono_<m>.silk` with `S` replaced by `FixtureSource`; compile it, then delete it.
- A public generic that calls a private method of another type of its module (`ScopeState.make()`)
  compiles alone, and V0029 does not flag it, but its instantiation fails with V0014 "imported
  type cannot be used as a value expression" at the caller (`generic_private_method`). Make the
  method `pub`. The same holds for private methods of the generic's own type and for
  private free functions it calls: the instantiation then fails with C0070 "use of undeclared
  identifier" and C0110 at `<module>:1:1` of the instantiating module (LayoutPass.reuseKept,
  frameSelectionIndex). Make every private function that a public generic reaches `pub`.
- An interface method with `Self` inside a generic type (`Option<Self>`, `Result<Self, E>`)
  cannot be implemented: every impl gets V0038 (`interface_self_type_argument`). `Self`,
  `&mut Self` and `*Self` work. `Measure.forkForWorker` therefore takes `worker: *Self`
  storage and returns `Result<bool, LayoutError>` (geometry.silk); its default is `.Ok(false)`.
  A caller that upstream matches on the `Option<M>` gives the payload of an `Option<M>` local:
  `unsafe { Type.initVariant(&mut forked, .Some); var outcome = Measure.forkForWorker(measurer,
  alloc, @cast<*M>(&mut Type.payload(&mut forked, .Some))); ... }`, and sets the tag back to
  `.None` before anything can drop it when the result is `false` or `.Err`
  (parallel_base `appendForkedChunk`).
- The original Silk `static name: T` parameters (compile-time values) do not exist in Silk; they become
  ordinary parameters (the translator drops `static`). A function that keeps one compiles
  alone as a generic but fails at its first instantiation with errors at the caller.
- A multi-line `return if c { a } else { b }` is left as it is by the translator; write
  `return (c) ? a : b`.
- Constants the plan slice puts after their first use fail with C0070 once a generic that
  reads them is instantiated (or in `mono.py` output). Move the `const` items above the
  functions (engine_base keeps all its constants first).
- A value whose type carries a lifetime parameter, popped or returned from a `&mut` method,
  keeps the receiver borrowed while it lives: `var last = list.pop()` followed by `list.length()` is V0071
  when the element type is `PreparedInline<'source>` (`pop_keeps_lifetime_receiver_borrowed`).
  For the original Silk's pop then `Intrinsic.replace(&mut list.asMutSlice()[i], last)` use
  `list.popReplace(i)` (list.silk), which does both. `list.get(i)` has the same effect; read
  `list.asSlice()[i]` instead (inline_layout analyzeAnchors).
- An interface method called by its interface name takes the receiver first and the allocator
  second: `TextMeasure.analyze(measurer, alloc, ..)`. The translator puts `alloc` first there,
  and it adds `alloc` to some `run` calls whose callee takes none (`TextFlow.checked`,
  `Fragmentainers.validate`); the instantiation reports V0099 at the caller.
- Inside a generic function, a literal of a generic struct needs its type arguments:
  `BoxTree<'a, S> { .. }`. Without them the instantiation fails with errors that name no line
  of the module (V0017, V0024, V0084, C0067 at the caller) (`generic_struct_literal_infer`).
- The direct backend at `-O1` and above miscompiles `Fragmentainers.get`: in horizontal-tb
  `var extent = rect.height` followed by `if (mode != HorizontalTb) { extent = rect.width }` gives the width
  (`direct_opt_enum_ne_select`). -O0 and llvm are right. fragmentation.silk writes the same choice
  the other way round. To find such a function: compile `tests.silk` with `-c --out-dir` at -O0
  and -O2, link mixed units with `cc` to find the unit, then weaken symbols with `objcopy -W`
  to take single functions from either build.
- The direct backend at `-O1` and above also miscompiles a flag assigned a comparison inside
  a nested `if` and tested after it: `var opened = false; if (..) { if (..) { opened = target ==
  group; } } if (!opened) { .. }` runs the guarded block when the comparison held
  (`direct_opt_bool_from_compare`). inline_layout `emitTextLine` writes
  `if (target == group) { opened = true }`. Found by the harness (css_layout/harness): a
  direct -O1 build differed from the original Silk on 52 fixtures, -O0 and llvm on none. To find such a
  site in the harness, `--out-dir` units do not help (the generic engine is one unit,
  `main.o`, with calls resolved inside it); rewrite candidate sites on a scratch copy and
  bisect over them (`/home/user/port/harness_tools/site_bisect.py`).
- `silk fmt` turns `match a { .. } && match b { .. }` into `match a { .. } & &match b { .. }`,
  which fails with C0112 (`fmt_match_and_match`). Bind each match to a local.
- A public generic that calls a private method: see above (`generic_private_method`); positioned
  `InsetAxis` and `RunBuilder` hit it from engine.

## 15. Performance deviations

These change the form of the translation, never its behaviour. The harness output stays
byte-identical to the original Silk's. Measurement tools are in `/home/user/port/perf_tools` and the
compiler repros in `/mnt/project-files/migration/css-layout/compiler-perf`.

- The original Silk `return run f(..)` is `return f(..)`, not `return .Ok(try f(..))`. Both return the
  callee's error or value unchanged, but both backends copy the payload twice for
  `.Ok(try ..)` (a 240-byte `Result<Layout, LayoutError>` per call level), and return the
  callee's `Result` in place for `return f(..)` (`try_result_copies`).
  `perf_tools/ok_try.py --write <m>.silk` rewrites the form.
- Silk 723 inlines small callees from other modules (one level deep, none that return a large
  aggregate, within a per-caller budget), returns `Result`s in place and marks named locals'
  lifetimes. On the 823 benchmark fixtures llvm -O2 was then 1.12x the original Silk's release
  compute time and -O3 1.08x, without LTO. The changes below bring them to about 1.09x and
  1.04x (`/mnt/project-files/migration/css-layout/compiler-perf` has the measurements and
  the repros of what remains).
- `layoutBlockPassWith` (block.silk) is one always-inlined body, `layoutBlockPassBody`, with two
  out-of-line instances, `layoutBlockPassFlat` and `layoutBlockPassFragmentable`, one per value of
  `fragmentable`. In the flat one every fragmentation path folds away with its stack slots:
  its frame is 4.4 KB instead of 18.7 KB, near the original Silk's 4 KB, and as each nested block adds one
  frame, the recursion touches far fewer cache lines (3% of compute time on its own).
- `ResumeStore.set` takes the state by reference (`&ResumeState`, 400 bytes). Passed by value
  each call site kept its own copy in the caller's frame.
- Callers build cache keys in place, `var key = *input` followed by `normalizeKey(shape, &mut key, free)`,
  instead of `var key = cacheKey(shape, input, free)`: the cross-module call returned the
  192-byte key through a second copy (`compiler-perf/nrvo_cross_module`).
- `FragmentInput.continuous()` builds its break kinds and boundary from literals instead of
  `BreakKinds.none()` and `BreakBoundary.none()`, and `stored_input.continuous` compares the
  fields with those literal values instead of calling them, so neither calls another module
  on the request-caching path. `continuous()` returns a large aggregate and was not inlined.
  The calls it and `stored_input.continuous` made were one level beyond what is imported, so
  they also stayed calls (`compiler-perf/cross_module_limits`).
- The pass ends with the block around it instead of `_ = boxes`, which copied the
  2.4 KB `LayoutPass` before dropping it.
- What remains is mostly the backend's code for aggregates: call-result and struct-literal
  temporaries still get no `llvm.lifetime` markers (`literal_temporaries`; the named-local
  case in `stack_slot_reuse` is fixed in 723), so frames
  are larger than the original Silk's (`compute` 27 KB against 14 KB, `gridWithScratch` 11 KB against 5 KB),
  struct literals are zeroed and built in a temporary and then copied (`literal_temporaries`),
  and cross-module inlining stops at large aggregates and callers that used up their budget
  (`cross_module_limits`). Rewriting more sites by hand would move the port further from
  upstream for a percent or two each; it is not done.

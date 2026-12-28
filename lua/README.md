# Lua for trusted Silk tools

Run text in **PUC Lua 5.5** and read a number, a string, or a table of rows. This is an optional host, not a Lua implementation. There is no graphics dependency, link flag, C shim to build, or installed-header requirement. Use [director](../director/README.md) for animation cues, not this package's private native interfaces.

## First result

Use a trusted standard 64-bit Lua 5.5 shared library and pass its path explicitly. On the tested macOS machine, from `lua/example`:

```sh
LUA=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
silk run --backend=direct -O3 -- "$LUA"
silk run --backend=direct -O3 -- "$LUA" 'return math.sqrt(81)'
silk run --backend=direct -O3 -- "$LUA" 'return )'
silk run --backend=direct -O3 -- "$LUA" 'return 6 * 7'
```

Expect `21`, `9`, a nonzero exit with `sum.lua:1:` and a syntax error, then `42`. The second argument is **source text**, not a filename. The [example manifest](example/silk.toml) uses `lua = { path = ".." }` under `[dependencies]`. Adjust that relative path for your project. With `import lua` and `import std.mem { AllocRef }`:

```silk
fn total(heap: AllocRef, library: str) -> Result<f64, lua.Failure> {
  var vm = try lua.Runtime.open(heap, library)
  try vm.run("sum.lua", "local n=0; for i=1,6 do n=n+i end; return n")
  return vm.number()
}
```

`Runtime.open` loads the supplied binary, checks 5.5-specific exports before calling the version function, and acquires stable execution controls from `heap`. Each run creates a fresh Lua state. Neither the library path nor the script is found via an implicit environment variable or file read. Prefer an absolute path: platform dynamic loaders can search for bare library names. The loaded library itself runs native code; use only a trusted binary.

## Collect structured data

`runWith(name, source, before, after, options)` executes three **separate text chunks** in the order `before` → `source` → `after`. Empty wrappers are skipped. They share globals, not locals. Only the first value returned by the last executed chunk is retained. A prelude can define a plain Lua API and a postlude can return its records; no host callback has to parse a Lua stack. Inside a fallible Silk function:

```silk
var vm = try lua.Runtime.open(heap, library)
var opts = lua.Options.defaults()
opts.seed = 17
var before = "rows={}; function item(name,n) rows[#rows+1]={name,n,sourceLine(2)} end"
var source = "item('nuts',6)\nitem('bolts',3*4)"
try vm.runWith("stock.lua", source, before, "return rows", opts)
var count = try vm.rows()
var part = try vm.textAt(2, 1)
var quantity = try vm.numberAt(2, 2)
var line = try vm.numberAt(2, 3)
```

This yields two rows, `bolts`, `12` and line `2`. `sourceLine(1)` asks for the calling function's line; `sourceLine(2)` asks one frame farther up. Lua tail calls can remove a frame. In a coroutine wrapper, `error(message, 0)` rethrows the original source diagnostic without adding a wrapper location.

| Operation | Contract |
| --- | --- |
| `number()` / `text()` | Require an actual Lua number or string, without string-to-number coercion. Numbers become `f64`; do not rely on exact integers beyond 2⁵³. Check finiteness where your application needs it. |
| `rows()` / `numberAt(row, column)` / `textAt(row, column)` | Dense **1-based** sequences of sequences, indices and length `usize`. Length follows Lua `rawlen`, not an enumeration of keys. Avoid holes and maps. Lookups use raw indices and restore the stack on both success and error. |
| `text()` / `textAt(...)` | Borrowed bytes, possibly containing NUL. Copy before `clear()`, another run (even a failing one), or runtime drop. Numeric values are copies. |
| `clear()` / drop | `clear()` closes the current state and releases its allocations, retaining the library. Drop closes the state before unloading the library. Keep the allocator alive and stable throughout. Use a reclaiming allocator for repeated runs. |
| `peakBytes()` | Highest requested live Lua bytes in the most recent run, including initialization, excluding the library, host controls and allocator overhead. |

Use one runtime at a time on its owning thread. A new run discards the old result; a failure closes the failed state. To retain an application snapshot across a bad reload, copy and validate the entire candidate first, then replace the previous owned snapshot. There is no existing project-wide Lua runtime to migrate or enable. Pure Silk programs need no changes.

## Limits and trust

Start with `lua.Options.defaults()`; a zero-filled `Options` is **not** a valid budget.

| Field | Default | Accepted values and cost |
| --- | --- | --- |
| `seed: u32` | 0 | Lua state seed and `math.randomseed(seed, 0)` per run. For repeatability use ordered sequences, not hash iteration or address strings. |
| `bytes: usize` | 8 MiB | 64 KiB–64 MiB of live requested allocations across all chunks and threads. The Lua allocator delegates to the caller's allocator. |
| `instructions: u32` | 5,000,000 | 1,000–100,000,000. One shared counter, charged in blocks of 1,000 by instruction hooks and once per created coroutine to cover short threads. A partial final block rounds up. |
| `progress` | `.None` | `.Some(check)` with `fn check(charged: u32) -> bool`. Invoked synchronously at zero, then on each charge. Return `false` to cancel. Do not reenter the runtime or unwind from this callback. |
| Source | Supplied by caller | At most 65,536 bytes **each** for source, prelude and postlude. Text only; bytecode is rejected. Source name: 1–96 bytes without control bytes. Lua abbreviates long names in its own diagnostics. |

Use **trusted scripts only**. This is not a sandbox or a wall-clock timeout. The host opens base functions, math, string, table, UTF-8 and a subset of coroutines (`create`, `yield`, `resume`, `status`). It does not expose `io`, `os`, `package`, `require`, `debug`, `load*`, `dofile`, metatable access, `pcall`/`xpcall`, `print`, `warn`, `collectgarbage`, `math.randomseed` or `string.dump`. There is no public raw native API. The internal debug hook and source-line lookup are captured privately. Hooks cannot interrupt parsing, native library work or long-running C operations such as expensive string patterns. A cancellation or instruction stop remains a failure even if Lua ignores a failed `resume`.

The binding expects **stock 64-bit PUC Lua 5.5** with 8-byte `lua_Integer` and `lua_Number`, default pointer-sized `LUA_EXTRASPACE`, and the normal exported standard libraries. Do not use custom ABI builds, Lua 5.4, LuaJIT, or a Lua executable. Symbol checks are not a proof of ABI compatibility. The 5.5 constructor takes an explicit seed. Module initialization happens under a protected Lua call; the loader accepts text only. The allocator and cancellation callbacks return normally; the hook raises an error in Lua **after** the Silk callback returns. No Lua error is raised through a Silk callback frame.

## Diagnose and retry

Every fallible operation returns `Result<…, lua.Failure>`. `failure.code` distinguishes the cases below. `failure.message()` borrows the diagnostic stored inline in that failure (256 bytes maximum, `...` marks truncation). It survives runtime teardown. `failure.line` is the first `:line:` in a source diagnostic, or zero if unavailable. Print the original library path or source name alongside the error. The binding does not retain either input.

- `Library` / `Incompatible`: correct the path or use a compatible binary and reopen.
- `Name` / `Source` / `Limits`: fix the indicated input and rerun.
- `Syntax` / `Execution`: fix the source at the reported line. Non-string errors cannot carry an inferred location.
- `Memory` / `Allocation`: reduce work, raise the explicit Lua byte cap within its range, or free caller memory. `Instructions` / `Cancelled`: shorten the work or change the budget or progress policy.
- `ResultType` / `Index`: read the matching type or use a valid 1-based row and column. These errors leave the result intact.

## Verification

From `lua`, with Silk 11966 and the library available:

```sh
export SILK_LUA=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
export SILK_LUA_INCOMPATIBLE=/opt/homebrew/lib/libluajit.dylib
for backend in direct llvm; do
  silk test --backend="$backend" -O3 --cfg allocChecks -- --no-cache
  SILK_LUA_BENCH=1 /usr/bin/time -l .silk-cache/out/lua --no-cache
done
```

These variables select **test fixtures only**. Omit either when that fixture is unavailable: corresponding tests report skips, while an explicitly selected invalid fixture fails. The benchmark measures 100 open/run/drop cycles and 100 runs reusing the library with a fresh state each time. The tests also sweep allocator refusal during startup and execution, check recovery, and exercise cancellation across coroutines. Tested on Apple Silicon macOS with PUC Lua 5.5.0 and LuaJIT as an incompatible fixture. Other platforms and ABI variants have not been verified.

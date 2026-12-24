# SilkJS lexer, parser, bytecode and interpreter

This package ports [the engine’s lexer, parser grammar, debug positions, source comments and extended UTF-8](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/src). Use a local dependency on this directory and `import silkjs`.

## Lexical analysis

`Lexer.make(alloc, source, LexicalContext.script())` borrows immutable bytes. Use `moduleSource()` for strict module code and `jsonSource(extended)` for JSON or the QuickJS extended JSON grammar. `functionContext` derives a context for functions, arrow parameters and class initializers. The lexer never executes input.

- `next()` returns a token or a `LexError` with a byte offset, reason, detail and `message()`. [Token ordinals](tokens.silk) match QuickJS. Most punctuation uses the ASCII code. End of input is -86 and a literal NUL is 0. Token offsets are half-open. Call `SourceIndex.tokenStart(token)` to locate the first byte in both coordinate systems.
- `spelling(token)` includes delimiters and escapes. `value(token)` returns decoded identifier names, cooked strings or templates, or a regular expression body. `raw(token)` gives the string or template contents with template line endings normalized. Invalid tagged template escapes leave the cooked value absent. Escaped surrogate code units remain separate in extended UTF-8. `flags(token)` returns the unvalidated regular expression flags.
- An ordinary numeric token has a binary64 `number`. When `token.bigint` is set, use `lexer.bigint(token)` to materialize unsigned little-endian 32-bit limbs. Unary signs are separate tokens in JavaScript. JSON accepts signs as part of the numeric token.
- The parser controls `rescanRegExp(slash)` and `continueTemplate(closingBrace)`. A template separator of 36 indicates a substitution, 96 the final backtick. `save(token)` and `seek(position)` rescan under the current mode. `token.canInsertSemicolon()`, `peek`, `detectModule`, `skipParens` and `bracketAhead` support parser lookahead. Bracket scans use a separate cursor, cache nested spans of at least 16 tokens and stop after 255 levels.
- The lexer owns interned names and decoded literal storage. Copying a token preserves its references until the lexer drops. Constant atom IDs match QuickJS. Dynamic atom IDs are local to the lexer. JavaScript line comments update `lexer.sourceComments` automatically. As in the pinned engine, a line comment consumes U+2028 or U+2029 without setting the next token’s line-feed flag.

[Lexer tests](lexer_tests.silk) cover the upstream lexical cases, binary64 rounding boundaries, directives and nested lookahead. Some parser-specific fast paths, lazy function-body skipping and the separate QuickJS BigInt arithmetic library remain outside this package.

## JavaScript and module syntax

[The parser](parser.silk) accepts a borrowed source string and returns an owned syntax tree. The lexer retains decoded values and interned names. Keep the original bytes alive and immutable for the life of the parser. Parsing reads source without executing it or loading dependencies.

```silk
import silkjs as js { LexicalContext, ScopeInfo }
import std.io
import std.mem.allocator { AllocRef }

fn inspect(a: AllocRef, source: str) -> bool {
  var p = match js.parse(a, source, LexicalContext.moduleSource()) {
    .Ok(v) => v,
    .Err(e) => { io.eprintln(e.message())
      return false },
  }
  var tree = p.tree()
  var root = tree[tree.len - 1]
  var id = root.firstChild
  while (id != js.NO_NODE) {
    io.println(p.span(id))
    id = tree[id].nextSibling
  }
  var info = match ScopeInfo.build(a, tree) {
    .Ok(v) => v, .Err(_) => { return false },
  }
  return info.sites().len == tree.len
}
```

- Use `LexicalContext.script()` for a script. Module mode enables static imports, exports and top-level await. `detectModule` implements QuickJS's shallow first-token heuristic. Select module mode explicitly when the host knows the source type.
- The [nodes](syntax.silk) use postorder allocation. `start` and `end` are half-open byte offsets. `op` carries a token ordinal or ASCII punctuation. `detail` contains an atom ID on identifiers, a `literals()` index on literal nodes and a `dependencies()` index on imports and reexports. Exports without a dependency use `NO_NODE`. For example, pass a literal token to `p.lexer.value` for its cooked string. Raw template segments remain available even for invalid tagged escapes.
- `dependencies()` deduplicates static requests by specifier, unordered attributes and evaluation or source phase. Slice `importAttributes()` with each request's `first` and `count`. `topLevelAwaits()` returns source offsets. Hosts may create a fresh `Parser.make` and use `parseProgramWith` to validate nonempty attributes through `ModuleAttributeHooks`. Rejection keeps the committed request and leaves the cursor on the closing brace.
- [ScopeInfo](scopes.silk) is optional. Build it on a complete tree to resolve identifier sites, declaration scopes, function frames and captures, including references before a declaration. Unresolved globals have `binding == NO_NODE`. This is a static analysis and does not model dynamic `eval` environments. Each `with` statement gets a hidden binding for its object, and `ScopeInfo.withs` counts them.
- `SyntaxError` carries a byte offset, one-based UTF-16 line and column, the actual and expected token kinds, and a message that survives parser teardown. For a custom nesting limit, set `parser.maxDepth` before calling `parseProgram()`. The default and maximum nesting limit is 512 grammar calls. Parse a full program once per parser instance.

The grammar covers expressions, patterns, functions and arrows, classes, control flow and modules. The parser produces syntax and binding information independently of compilation. The interpreter supports a subset of the grammar. The parser rejects declarations a statement position does not allow (sloppy code keeps Annex B functions in `if` branches and behind labels) and lexical redeclarations, including var hoisting through a lexical binding and catch parameter conflicts. When a program has a lexical declaration, catch clause or block-level function, it builds a `ScopeInfo` for this check. Regular expression literals are compiled once at parse time so an invalid pattern or flag is an early error, as in the engine. Deleting a private reference and `new import(...)` are rejected. It does not perform every other early error check, including invalid shorthand initializers outside patterns and module link errors. The runtime validates regular expressions when it creates a RegExp instance. The runtime uses the strict JSON lexer for JSON.parse, including a reviver callback. It accepts up to 256 nested levels. JSON.stringify supports indentation and escaping lone surrogates. Replacer callbacks, general toJSON methods and error details are incomplete.

## Parser validation and benchmark

[Grammar tests](parser_tests.silk) port the static restriction, import attribute, module request, template and parser cursor cases from the pinned original Silk engine. They also check operator precedence, nested captures, debugger scopes, diagnostic lifetime and depth rejection.

[The corpus runner](corpus.silk) checks acceptance and tree links for the upstream engine scripts. With the same `modules` revision in the adjacent directory, run the following in Bash from the checkout root.

```sh
silk --root "$PWD/silkjs" -O3 --backend=llvm -o build/silkjs-corpus silkjs/corpus.silk
build/silkjs-corpus ../modules/silkjs/modules/engine/tests/silkjs/*.{js,mjs}
silk task bench silkjs both
```

The pinned corpus has 322 top-level sources totaling 1,075,771 bytes. All parse with 217,183 nodes. This measures syntax acceptance and structural invariants. It does not execute the files or compare bytecode. [The benchmark](bench.silk) runs 48 independent lexer and parser passes over 28,160 bytes. Each pass includes allocation, checksumming and teardown. It should report 9,600 tokens and 7,553 syntax nodes per pass.

## Script execution

[The WebAssembly script command](../silkjs_wasm/) and [fixed-work guest](../silkjs_wasi_bench/) build the engine on wasm32. Module path resolution is purely lexical. The engine needs no filesystem APIs. Its non-cryptographic Math.random generator seeds from a host `getentropy` call.

After a successful script parse, call `js.compile(a, &parser)` and pass the resulting owned bytecode to `js.VM.new(a, code)`. The [emitter](bytecode.silk) resolves local slots and captured frames, hoists named function declarations, lowers branches and records source offsets for each instruction. Source bytes and the parser can be released after compilation. The instruction format is local to this package and incompatible with serialized upstream code caches.

The `Function` constructor parses its argument list and body with the ordinary script parser. [Source boundary checks](dynamic_source.silk) reject fragments that would change the wrapper or add statements outside the body. Dynamic functions and indirect `eval` use the global script's lexical bindings. Direct `eval` can also read bindings visible at the call site. Appended routines live for the VM's lifetime. A `with` statement keeps its object in a hidden slot. The emitter probes each enclosing object before the static binding of a name, honoring `Symbol.unscopables`, and a function found on the object receives it as `this`. A compound assignment resolves its name twice, and code passed to direct `eval` inside a `with` body does not see the object. Sloppy `eval` declaration leakage and dynamic generator or async constructors remain incomplete.

For scripts with many unused routines, `VM.newWaiting(a, parser)` takes the parser by value and retains a private source copy until all deferred bodies have compiled. First invocation compiles a routine on demand. A host between turns can call `vm.waitingStubs(&mut ids)` and `vm.finishWaiting(&mut ids, budget)` to compile a limited number of pending functions. Rescan to discover nested functions after their enclosing bodies compile.

`writeImage(a, &parser, name)` produces a portable script image for the current engine build. `VM.loadNamed(a, image, path)` consumes the image, borrows its strings and function text, and decodes function bodies in their original instruction ranges on first use. Supply an empty path to keep the build name. An explicit path overrides the name in stack traces, including recursive calls. Use only compiler-produced bytes from trusted storage. `imageLoadable(bytes, PRELUDE_VERSION)` checks the format and checksum. The unsafe `ScriptImage.fromTrusted` constructor requires trusted provenance because instruction operands are unchecked.

`vm.census(a)` reads heap storage and the source and strings lent by a named image. Native hosts can append allocator rows with `rows.allocator(&pool)`, where `pool` is the observer's `poolCensus()` snapshot taken before allocating the rows. The reported shape hash comprises property hints and per-object membership masks. Hidden symbol-backed object state contributes to the opaque cell count.

The compiler combines common local reads and named property access, stores constant operands directly in instructions and initializes contiguous argument slots as a batch. Dense numeric `switch` statements use bounded jump tables. Computed case labels retain sequential evaluation. Adjacent local reads, returns and branches can share a dispatch. The VM charges each instruction separately and checks the remaining budget before combining them. Lowering changes can still change the number of instructions generated for a source expression. The interpreter reads the current instruction vector on each dispatch because an inspector callback can append bytecode. Hosts should use `code()` for inspection and leave the instruction vector to the compiler.

Ordinary property reads and writes cache a possible slot by interned name. A hit checks the key and descriptor before accessing the value. Data properties and accessor pairs share one 24-byte slot on x86-64. Constructor, class, lexical home and proxy references use 8-byte links. Bound receivers keep all 16 bytes of their value, including any numeric payload. Repeated constructors use the previous field count up to 128 as an allocation hint. They can still produce different keys and object sizes.

Call `vm.run()` once. The result is a tagged value or `RuntimeError`. For strings read `vm.program.strings.text(value.id)`. Values belong to their VM. Read `vm.output()` for captured print and console output, `vm.offset` for the last instruction’s byte offset, and `vm.thrown` for an uncaught explicit throw. The default `vm.limit` is 20 million bytecode steps. The VM caps native call depth at 128. Use `vm.setCallDepth(depth)` to request a smaller limit down to 16. Reaching a smaller limit throws a catchable RangeError. The VM releases its pools together on drop. A host may collect between completed calls as described below. Large or repetitive scripts can consume substantial memory. The instruction budget excludes native work and is unsuitable as a sandbox.

[The interpreter](runtime.silk) supports numeric and text operators, short-circuit evaluation, functions and closures, constructors and prototype lookup, array and object literals, common destructuring and default arguments, loops, switch, try/catch/finally and a subset of builtins. [Decimal conversion](format.silk) rounds the exact binary significand and uses the lexer to check shortest round trips. See [runtime tests](runtime_tests.silk).

[Synchronous generators](generator.silk) suspend the operand stack, lexical environment, pending exceptions, finally actions and open iterators. They support `next`, `throw`, `return` and delegation via `yield*`. Array destructuring, including rest bindings, consumes the iterator protocol and closes partially consumed iterators. [Runtime tests](runtime_tests.silk) resume a generator across repeated collections and frame compaction. Hosted async functions reuse these frames across awaits. [Async generator tests](../silkjs_runtime/async.cjs) queue operations while the generator is suspended. The native and portable prelude images share the version in `bytecode.PRELUDE_VERSION`.

The `stack` property on constructed errors records active function names, including resumed generators. It has no source positions or source maps. At native depth 64 the VM can suspend up to 4,096 recursive calls to the same function while reusing one native frame. This applies to bare synchronous calls with simple parameters, no exposed local bindings, no pending cleanup and the default call limit. Debugging, profiling and interrupt hooks keep the ordinary call path. The instruction budget applies to every recursive call. Suspended calls share one entry in error stacks. Hosted async functions reserve the last 16 levels to convert recursion errors into promise rejections.

Array searches now cover `lastIndexOf`, borrowed methods, inherited elements, sparse entries and conversion of the starting index. [Range arithmetic](array_range.silk) is independent of the VM. The interpreter supports overlapping `copyWithin`, `reduceRight`, `findLast`, `findLastIndex`, `flat`, `flatMap` and custom species constructors for array-producing walks. Indexed walks are bounded at 4,194,304 elements and flattening at 128 nested calls. Some generic array methods, exotic descriptors and proxy operations remain partial.

The [invocation tests](../silkjs_runtime/invocation.cjs) cover bound receivers, argument prefixes, descriptor getters, derived classes and lexical `new.target`. Routines that need `new.target` capture it in an extra local slot. `Function.prototype.apply`, `Reflect.apply` and `Reflect.construct` share argument extraction, including array-like objects, holes, indexed getters and typed views. Lists with one million or more arguments raise a range error. The runtime CLI also checks [62 hosted scripts](../silkjs_runtime/host-fixtures.txt) that require globals such as Promise, WeakRef, Map or Int8Array.

The [arguments tests](arguments_tests.silk) cover shared parameter bindings, duplicate names, strict accessors and aliases that survive collection. Replacing a mapped argument with an accessor, making it read-only or deleting it breaks the link to its parameter. The [for-in tests](for_in_tests.silk) check prototype changes, hidden properties, proxies and suspended loops.

Object iterators can implement `[Symbol.iterator]()`, `next()` and `return()`. The VM consumes them through `for...of`, array spread and `Array.from` with an optional mapper. It closes them on early loop exit, return and exceptions in the loop body. Arrays and strings retain their specialized iteration paths. Array.from also supports array-like objects without iterators. Custom overrides on arrays and strings and Unicode code-point iteration remain incomplete.

The following command runs the original self-checking scripts in [the fixture list](runtime-fixtures.txt) from the adjacent pinned checkout. The list contains 193 scripts, including checks for intrinsic method identity and Annex B escape sequences. The selection covers mapped arguments, closures, TDZ checks, exception paths, comparisons, construction, bitwise operations, decimal formatting, string coercion, regular expressions, private fields, property access and proxies. Passing a script checks observable behavior for that case. It does not establish that the corresponding optimization or garbage collection strategy has been ported.

```sh
silk --root "$PWD/silkjs" -O3 --backend=llvm -o build/silkjs-run silkjs/run.silk
while read -r fixture; do
  build/silkjs-run "../modules/silkjs/modules/engine/tests/silkjs/$fixture" || exit 1
done < silkjs/runtime-fixtures.txt
```

Many advanced constructs return `Unsupported` when reached. Missing features include asynchronous scheduling in the standalone VM, independent realms and most standard library objects. Binding and coercion semantics, per-iteration captures, property descriptors, arguments aliasing, Unicode operations and builtins remain partial. Unsupported behavior can also yield a different result or error. No execution performance parity with upstream is established.

For a repeatable comparison, run `SILK=silk bash silkjs/differential.sh` from the checkout root with Node.js available. This executes the listed trusted scripts in Node as well as both Silk backends. It also checks four upstream module graphs on both backends. The class subset covers base classes, common inheritance patterns, constructors, public and private fields, static members and getters. Object.assign accepts class, function, object and array destinations. It invokes ordinary accessors and skips hidden properties. Primitive destination boxing, proxy traps and key ordering remain partial. Proxies support selected object and array operations, including key enumeration and descriptor traps. Object descriptors and freeze/seal semantics are incomplete.

## Object and Reflect

[Reflect method metadata](reflection.silk) follows the 13 operations in
[SilkJS's Reflect intrinsics](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/src/js_reflect_intrinsics.silk).
The VM shares property-key conversion, descriptor validation, prototype
changes, and integrity checks across Object and Reflect. Object.fromEntries
closes a custom iterator if processing an entry throws. The VM retains local
Symbol descriptions through collection, including symbols used only as keys.

`Object.keys` visits ordinary fields in property order without evaluating
accessors. Proxy enumeration snapshots the keys before consulting descriptor
traps. Array indices with explicit descriptors keep their attributes and
accessors alongside the dense elements. Enumeration, object spread and
`Object.assign` visit each index once. Ordinary arrays need no descriptor
allocation for indexed writes.

From this directory, compare the optimized runtime with Node 24 and the
pinned SilkJS `test()` and `test_enum()` functions. Omit `--modules` to run
only the self-contained differential.

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && silk build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 object_check.py ../silkjs_runtime/.silk-cache/out/silkjs --modules ../../modules
done
```

For performance comparisons, run `python3 object_bench.py BASELINE CANDIDATE`
with two CLI binaries built for the same backend. The benchmark checks
the output, alternates execution order and reports median child CPU time.
The [Test262 suite](../silkjs_test262/README.md#object-and-reflect)
covers every Reflect method, nine Object methods and Array length.
Some built-in function properties and proxy invariants remain incomplete.

### Array length

Assignment, descriptor changes and array mutations share the length rules
in [the VM](runtime.silk). Shrinking stops at the highest nonconfigurable
index. A request to lock the length still takes effect after a partial
truncation. The [Node comparison](array_length_cases.cjs) checks resulting
elements, keys, descriptors and exceptions.

Arrays retain dense storage through 4,194,304 slots. Larger indices use
the ordered property table, with the logical length in the existing object
header. Skipping holes past this limit during indexing and enumeration needs
no allocation proportional to the highest index. Large-array support is
partial. Most array methods reject lengths above the dense limit, splice
operations bound the number of elements moved or deleted, and native
helpers that walk the dense prefix do not visit sparse entries.

## Dates and primitive wrappers

[Date arithmetic and formatting](date.silk) and [date parsing](date_parse.silk)
port the [SilkJS engine's Date implementation](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/src).
Dates retain their clipped numeric value in the existing object header.
An ordinary Date instance has no extra mutable storage for its calendar
fields. The VM supports construction, call syntax, UTC and local accessors,
overflow normalization, setters, string and JSON conversion, UTC and ISO
formatting, ISO parsing, and selected legacy formats. Primitive wrappers
use a collector-traced slot. The JS API also includes `isPrototypeOf`,
`Reflect.apply` and `Reflect.construct`.

Linux and macOS use the system timezone offset. Freestanding Wasm uses
UTC for calendar operations and reads the wall clock via `clock_gettime`
with clock ID zero. Locale methods implement SilkJS's fallback formatting.
Locale-specific calendars, localized time zone names, Temporal, cross-realm
construction, arbitrary legacy string parsing and complete primitive
wrapper prototypes remain outside this implementation.

To compare with Node 24.22.3 from this directory, build the runtime and run

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && silk build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 date_check.py ../silkjs_runtime/.silk-cache/out/silkjs --modules ../../modules
done
```

The [differential suite](date_check.py) checks 91 local records and
53 assertions from SilkJS's pinned `test_builtin.js` in each of UTC,
Europe/Rome and America/New_York. See [the Date Test262 run](../silkjs_test262/README.md#dates)
for coverage of constructor and method semantics.

[date_bench.py](date_bench.py) compares the previous JS clock wrapper
and the Date intrinsic within the same CLI using alternating run order,
11 rounds and a checked count of 50,000 positive timestamps. On Linux
x86-64 with `-O3 --cfg allocChecks`, median process CPU time including
startup went from 48.31 to 40.10 ms for Direct and 37.34 to 28.95 ms
for LLVM.

## Byte storage for native providers

Use `vm.initBuffer(owner, bytes, maximum, resizable)` to move a ByteBuf into a fresh object. Call `vm.initView(view, owner, offset, size, tracking, node)` on another fresh object to alias a range of the backing store. Tracking views follow changes in backing size. The node flag selects Buffer serialization. Both flags are independent of the JavaScript prototype. In a script prelude, use `Object.create(ArrayBuffer.prototype)` for the owner and the appropriate view constructors to expose standard methods. The [runtime package](../silkjs_runtime/) does this automatically.

`vm.initTypedView(view, owner, offset, size, tracking, kind)` binds a numeric view without per-element objects. The offset and size are bytes. Kinds 0–11 follow the Node-API typed array order, 12 selects DataView. Use `vm.viewKind`, `vm.viewOwner` and `vm.viewOffset` to inspect one. `vm.size` counts indexed elements and `vm.byteLength` counts bytes. A tracking numeric view rounds its available byte range down to a whole element. The implementation uses little-endian storage. BigInt arrays wrap writes to 64 bits and preserve signedness on reads. Indexed reads, writes, shared and copied slices, fill, set, iteration and common array methods are covered. The full TypedArray method set, exotic property descriptors and all coercions remain incomplete. See the [Node differential checks](../silkjs_runtime/typed.cjs).

- `vm.hasBytes(value)`, `vm.isView(value)` and `vm.isNodeBuffer(value)` distinguish owners and views. `vm.byteLength(value)`, `vm.bytes(value)` and `vm.bytesMut(value)` respect view offsets, resize and detachment. Byte slices are borrowed only until the next VM mutation. `vm.copyBytes` handles overlapping ranges.
- Unsafe `vm.initExternalBuffer(owner, ptr, length, context, release)` registers a fixed allocation owned by another subsystem. The caller must guarantee a stable byte range and exclusive access for the duration of a borrow. A successful result transfers exactly one call to `release(context)` to the VM at detachment or teardown. On false or error the caller keeps that obligation. The release function must not reenter the VM. Native `vm.resizeBuffer(owner, 0, true)` detaches the range. Script resize and transfer of external storage are rejected.
- For standalone embedding `silkjs.bootstrap(&mut source)` appends the [binary prelude](binary.silk). It expects a JavaScript function named `native`. Dispatch the `b:` operations to `silkjs.dispatch` after stripping the prefix. See [the runtime host](../silkjs_runtime/host.silk). This byte support does not link SQLite, OpenSSL or other optional providers.

## ES modules

[The linker](modules.silk) works entirely with registered source units. Start with `var bc = js.Bytecode.bundle(a)`. For every module, parse with `LexicalContext.moduleSource()`, then call `bc.addModule(name, &parser)` and retain the returned module index. Parsers can be dropped after registration. Call `bc.link(entryIndex)` once all sources are registered and before moving the bytecode to `VM.new`. Handle `LinkError` before evaluation. Discard a bundle on registration or link errors. A VM can also automatically link the first registered module at startup. On success, `vm.moduleExport(index, "name")` reads a live binding after evaluation.

Names use lexical path normalization. Relative requests resolve against the referring unit. Bare names refer to explicitly registered names. The library never fetches files or packages. [The command line runner](module_runner.silk) reads only the paths supplied on the command line. The first path is the entry.

```sh
silk --root "$PWD/silkjs" -O3 --backend=llvm -o build/silkjs-module silkjs/module_runner.silk
d=../modules/silkjs/modules/engine/tests/silkjs
build/silkjs-module "$d/module_using_export.js" "$d/module_using_export_fixture.mjs"
```

Use `js.Bytecode.silkBundle(a)` for the original Silk loader's name resolution.
It consumes leading `./` and removable `../` segments and preserves internal
segments in package names. A failed link can be retried after registering a
missing dependency. `moduleNamespace`, `moduleMeta` and `modulePrivate` return
independent host pins. `setModulePrivate` consumes its pin. See the
[module ownership tests](module_port_tests.silk). Tagged templates keep one
frozen cooked/raw pair for each expression site, including across collections
and in packed programs.

[Module tests](module_tests.silk) cover graph instantiation, cyclic imports, function hoisting, read-only live bindings, namespace and default imports, star re-exports, import errors, `import.meta.url`, immediate awaited dynamic imports and module-level synchronous disposal. Static source-phase imports fail before execution because this host has no source objects. Top-level await and `Promise.resolve` handle immediate values synchronously. Pending jobs, general promises, asynchronous disposal, full block-level cleanup, complete namespace descriptors, URL-based host resolution and code-cache workers are outside this subset. The module fixture check evaluates the upstream code-cache library graph directly. It does not execute the worker or code-cache driver.

### Native storage and tracing

Use `Value` for ordinary guest values. `VM.own` returns a pin for a host that
needs a guest reference to survive collection. `ValueSlots` and `StableFrame`
have fixed backing allocations, even when their owners move. Their contents
are borrowed. Pass live ranges as roots during collection or hold separate
pins. Use `FrameSlots.borrow` to update an existing argument slice. A
`ScopePool` can recycle small buffers once all captures have detached.

For a native activation, `CapturedScope.open` takes a spare buffer when
available. Move one owned handle per captured closure into `capture` and
call `share` for each external reference to that handle. The last `leave`
releases the pins and recycles the slots if every handle belongs solely to
the scope. If it returns false, keep the scope for a later `enter` and
`leave`. The VM reclaims unreachable guest objects at its next collection.

`HeapCell<T>` owns a stable, typed native payload. Its `ValueBits` aliases
encode the QuickJS tag numbers. They refer to this host allocation and cannot
be passed as VM object indices. Conversion through `immediate` and `unpack`
is available for booleans, null, undefined, uninitialized values, numbers and
signed 48-bit BigInts. Native retain and decrement operations require a live
owner. They adjust the reference count only. The owner must survive until
all aliases have been released. Dropping it runs the payload destructor.

Use `VM.setAllocationRealm` with a guest context object and `VM.setRecording`
to track future allocations. `allocationContext` returns the original context
while the object remains live. Collection can reclaim the context and its
recorded objects together when no external roots remain.


## Packed SilkJS bytecode

[The QuickJS modules](quickjs/) inspect the original packed instruction format used by the pinned original Silk engine. [Stack analysis](quickjs/analyze.silk) visits reachable instructions and reports the maximum stack depth, argument mutation and diagnostic location. Reuse a `StackScratch` across functions to avoid clearing the work tables on each pass.

[Code validation](quickjs/validate.silk) checks every instruction boundary, frame index, fusion prefix and branch destination before tracking iterator markers, catch handlers and return addresses across reachable paths. The caller supplies frame and scope sizes. Separate checks are still needed for a complete serialized object graph, including atom, class and function ownership. The Silk interpreter executes its own instruction format.

Run the [literal vector and metadata tests](quickjs_tests.silk) and check table generation from the pinned checkout.

```sh
silk --root silkjs --backend=direct -O3 --cfg allocChecks -o build/quickjs-tests silkjs/quickjs_tests.silk
build/quickjs-tests
python3 silkjs/quickjs/generate_opcodes.py --check
```

## Locations and byte encoding

- [ByteBuffer](byte_buffer.silk) keeps used bytes separate from writable capacity. Use `reserveFilling` to reserve a large allocation while initializing only the next writable region. Self-appends keep offsets valid across growth. Operand reads, writes and patches are little-endian.
- [Debug positions](debug_positions.silk) support bounded collection with `PcSourcePositions`, source spans with a known starting coordinate via `SourceIndex.fromOffset`, and lookup on unencoded entries via `pendingLocation`. Unsigned and ZigZag-signed LEB128 reads leave the cursor unchanged on malformed input.
- `encode(codePoint, out)` and `decode(bytes)` implement QuickJS extended UTF-8, including isolated surrogates and shortest-form sequences of up to six bytes for 31-bit values. Use ordinary UTF-8 validation for user-facing text. Encoding returns zero on invalid values or insufficient space. Decoding returns the first value and byte count or `.None`.
- Pass only lexer-confirmed line comment ranges to `SourceComments.line(source, start, end)`. The stored byte offsets name the most recent source URL and source map directives. An empty or malformed recognized directive clears its previous value.
- `SourceIndex.build(alloc, source)` borrows immutable bytes and caches both coordinate systems every 256 bytes. `locateBoth(offset)` returns zero-based positions. Legacy locations count UTF-8 leading bytes and LF. ECMAScript locations count UTF-16 code units and recognize CR, LF, CRLF and both Unicode separators. The source must have fewer than 2³¹−1 bytes.
- `encodePc2Line(alloc, &mut index, mode, definition, positions)` returns an owned QuickJS PC2LINE table. Specify `.Legacy` for statement positions or `.Ecma` for call sites. `Pc2Line.make(table)` borrows the table. Reader `lookup(pc)` returns one-based coordinates, resumes on forward queries and restarts on backward ones. Use `FUNCTION_DEFINITION_PC` for the header. Missing or malformed entries yield (0, 0).

Run `silk task check silkjs both` and `silk task optimized silkjs both` from the checkout root. Tests use independent upstream table bytes. See [LICENSE.quickjs](LICENSE.quickjs). [Registry resolution](../silkjs_pm/) and [compression](../compression/) are separate modules.

## CLI and runtime host

[The runtime package](../silkjs_runtime/) builds the `silkjs` command, follows imports, provides Node-style builtins, and schedules timers and promise callbacks. The standalone VM keeps its existing synchronous behavior. A host can register scripts with `Bytecode.addScript`, redirect individual graph dependencies before linking, and set `vm.prelude` to a bootstrap module. Read the entry completion through `vm.completion`. Spread calls, array splice/shift/unshift, string prefix and suffix checks, and Math.sin/cos/exp/random are available without the runtime. Math.random uses a per-VM generator seeded from OS randomness and is unsuitable for cryptography. Embedders can call `vm.seedRandom(seed)` to replay a stream. Seed zero selects the same stream as one.

`Math.sumPrecise` accumulates binary64 inputs exactly and rounds once, even when intermediate totals exceed the finite range. It accepts arrays, typed arrays and custom iterables. A non-number element throws a TypeError and closes a custom iterator. `Math.hypot` uses a scaled binary step for each successive number. `Math.f16round` and `Math.fround` round directly from binary64.

## Debugger integration

The [optional in-process inspector](../silkjs_inspector/) uses `Bytecode.addDebugUnit` to keep source text for selected scripts and to emit debugger statements with local slot metadata. `VM.compileDebug` appends trusted scripts without changing the existing module graph. Each compiled routine and the required strings remain pinned for the VM lifetime. Ordinary programs use the existing compilation path without source retention or pause metadata.

## Optional native providers

Use `vm.runWith(name, &mut provider)` to install one synchronous global function for a VM run. Implement `NativeHost.call(self: &mut Self, vm: &mut VM, args: NativeCall) -> Result<Value, AllocError>` in the provider. The host can dispatch to multiple capabilities using the first argument. A regular JS module can expose a public API over that function. The [SQLite provider](../silkjs_sqlite/) is one example. Ordinary `vm.run()` installs no provider.

- `vm.nativeFunction(name)` creates an additional function handle for the installed dispatcher. Read `args.name(vm)` to distinguish handles. `vm.globalValue(name)` looks up a global without evaluating source.
- Use `vm.callbackWith(name, &mut host, function, args)` after a successful run to execute queued script callbacks with the host reattached. Use `vm.callbackScoped` for explicitly scoped callbacks during a provider invocation. A scoped callback can re-enter the host, so release active internal borrows before calling it. Both calls clear the temporary provider reference on return.
- Read `args.count` and `args.arg(vm, i)`. Missing arguments yield `undefined()`. Use `vm.asText`, `size`, `keyAt`, `valueAt` and `getField` to inspect strings, arrays and own data properties. These accessors skip prototype lookup, getters and proxy traps.
- Build return values with `vm.string`, `object`, `array`, `put`, `setField` and `push`. `vm.raise(value)` throws a catchable JS value. `vm.arity(function)` reads the declared parameter count. `vm.callback(function, args)` calls a script function. Check `vm.fault` afterwards. The provider is detached during its call, including callbacks, to prevent recursive borrowing.
- `vm.valueToAtom(value)` requests a string hint from objects, preserves Symbols and returns nonnegative 31-bit integers as immediate Number keys. Other keys are interned strings. Pass a successful result to `vm.put`. Check `vm.fault` after coercion because script can throw.
- [Native operator adapters](operator_slots.silk) use the parser's token numbers. `applyUnary` replaces its slot, and `applyBinary` writes to the left slot and consumes the right. `applyUpdate` takes increment and postfix flags. Postfix leaves the converted old value in the input slot and writes its successor to the second slot. The old value survives a later arithmetic failure. Use independent host slots and check both the allocation result and the returned boolean. False indicates a pending VM fault.
- `vm.coerce(input, conversion)` borrows a handle. Choose a primitive hint, forced ordinary conversion, or one of the abstract String, PropertyKey, Numeric, Number and Object operations. `applyConversion` consumes its slot. `convertOwned` consumes a pinned handle and returns a pin on success. Identity conversions transfer the input pin without allocation. `compareOwned` consumes both pins and returns a Boolean. Check `vm.fault` even when comparison produced a Boolean because a failed StringToBigInt conversion can publish an unordered result with a pending allocation error.
- `vm.boxedData(box)` reads a primitive wrapper's traced payload. `vm.replaceBoxedData(box, value)` preserves the wrapper class. String indices and UTF-16 length are virtual own properties. Publishing the length after boxing requires no further allocation. `vm.setHtmlDda(value, true)` enables the special truthiness, loose equality and type behavior of a legacy host object. Use `vm.truth` if a value can be such an object.
- [BigInt](big.silk) stores signed and unsigned 64-bit native values inline. Larger values use canonical sign and magnitude limbs interned in the bytecode string pool. `vm.bigIntWords` accepts native 64-bit words in least-significant-first order. Use `vm.bigIntLow` for the low 64 bits, `vm.bigIntWordCount` and `vm.bigIntWord` for the full magnitude. `bigintValue` only extracts inline values. Arithmetic, comparisons, shifts, bitwise operations, radix formatting and fixed-width conversions are covered by [the Node differential](../silkjs_runtime/bigint.cjs). Limits for string construction, left shifts, powers and fixed-width conversions are about one million bits. Extremely large calculations can be expensive. Number rounding, error details and conversion of unusual inputs may still differ from Node.

Only use VM values from the same execution. Native providers are trusted code. They must validate script arguments and enforce their own resource limits. A VM step limit does not bound the work of a native operation.

## Iterator

`iteratorSource` installs the `Iterator` constructor, the helper methods
on `Iterator.prototype`, `Iterator.from`, `concat`, `zip` and `zipKeyed`.
Array, string, generator, Map and Set iterators share one
%IteratorPrototype%, so the helpers apply to all of them. The script is
[prelude/iterator.js](prelude/iterator.js). After editing it, run
`python3 silkjs/generate_prelude.py` from the repository root to refresh
[prelude_iterator.silk](prelude_iterator.silk). Hosts append the source after
`collectionSource`. The [runtime](../silkjs_runtime/) and the
[Test262 runner](../silkjs_test262/) both do.

## Native ordered collections

`MapStorage` keeps stable insertion order, normalizes signed zero and uses SameValueZero for lookups. Its cursors continue across deletion and reinsertion until exhausted. Call `close` on any cursor abandoned early. The table stores borrowed VM values, so include `appendRoots` in the host root list before collection.

The table follows pinned SilkJS semantics when an insertion succeeds but hash growth fails. The previous chains remain live and `takeGrowthError` retrieves the allocation error. On a short-circuited set predicate a throwing iterator close leaves the normal false return and the pending exception available separately.

## Heap snapshots

Call `vm.snapshot(a, roots)` between turns with live external handles from this VM. The host can use [Runtime.snapshot](../silkjs_runtime/lib.silk) to include queued callbacks. Both return an optional owned [HeapSnapshot](heap_snapshot.silk). An active VM returns `None`. Use a separate allocator for capture and encoding. The graph survives VM teardown and can be queried by prototype node index with `graph.queryObjects(a, index)`. Capture and queries read stored links directly, without invoking user code.

`graph.raw(&mut out)` writes the original Silk graph JSON v1. `graph.devtools(a, &mut out)` writes a Chrome DevTools snapshot with an original Silk v3 extension and returns false before writing on an invalid graph or a node ID outside the JavaScript safe integer range. The compact extension records exact edge labels, strengths, conditional keys and native byte charges. DevTools treats ephemerons as weak, so its retained sizes can be conservative. A backing store is charged once even if multiple views or wrappers share it. The allocation records include numeric backing addresses. Treat snapshots as private diagnostic data.

IDs are scoped to one capture. A live object's pool slot preserves its ID across captures, but collection can recycle a freed slot. Byte totals cover payloads and reserved backing storage. Allocator metadata, spare slots and external host handles are outside this accounting. Names use structural labels and field positions. Unreachable objects awaiting collection appear under borrowed inventory edges.

## Object lifetime and explicit collection

The VM uses pool indices for JS values. A host may run a tracing collection between completed calls by using the unsafe VM.collect(roots) API. Pass every externally retained value, including any queued callbacks, exported functions, native handles and objects whose byte storage is borrowed. The caller must guarantee that no unsupplied external handle or borrowed byte range will be used afterward. Object and string indices are reused. The collector declines reentrancy. Runtime.collect in [the host package](../silkjs_runtime/) enforces the supported root set for you.

A collection traces the global object, completion and exception values, module namespaces and live bindings, closure environments, mapped arguments, captured iteration cells, accessors, prototypes, proxies, bound calls, shared backing stores and explicit roots. It releases unreachable objects including cycles, removes unreferenced dynamic strings and compacts frames and local cells. A closure conservatively retains other slots in the same activation. The heap method returns counts of allocated pool entries. Immediately after collection they are the corresponding live counts. Collection remains explicit. Synchronous code can still retain temporary allocations until control returns to the host.

The [collector benchmark](gc_bench.silk) retains a cyclic graph of 80,000 objects through a single array root for 128 collections. It checks every edge afterward and verifies that dropping the root restores the baseline live count. The mark queue stores four-byte object IDs and consults the existing mark table for tags.

```sh
silk --root silkjs --backend=llvm -O3 -o build/silkjs-gc silkjs/gc_bench.silk
build/silkjs-gc
```

## Native strings and atom tables

[Native string owners](string_storage.silk) expose Latin-1 and UTF-16 storage, borrowed or consuming concatenation, code-unit slices, stable snapshots of rope leaves and cached flattening. A prepared builder transfers its allocation at finish. Every owner lives within its allocator's lifetime and is confined to its thread. `Strings.ownedText` copies a VM string into an independent owner and `Strings.fromText` interns an owner in the VM. The VM keeps its existing packed value and extended UTF-8 pool representation.

[AtomTable](atom_table.silk) implements the native atom registry. The 31-bit integer fast path needs no allocation. Permanent names share the [lexer spellings](atoms.silk). Dynamic slots unlink on the last atom or text release. Pair an interned or duplicated atom with `release`. A returned text owner can outlive the table and continues to own its characters. Numeric indices use ECMAScript shortest decimal formatting and distinguish negative zero. Run `python3 silkjs/generate_atoms.py` from the repository root to regenerate permanent IDs from the adjacent pinned source checkout.

## Numeric intrinsics

[Number](number_intrinsics.silk) exposes the shared parsing functions, all predicates and the immutable numeric constants. The optional per-realm `vm.localeNumber` hook receives the numeric primitive, locales and options. Without the hook the VM returns shortest decimal text.

[Math](math_intrinsics.silk) implements all 37 method slots. Transcendental functions use the pinned split-precision algorithms from the original Silk, including [exponentiation](number_power.silk) shared with the power operator. Run `SILK=silk python3 -B silkjs/math_check.py` on a POSIX host. The probe checks 3,938 exact binary64 power results against the original OpenLibm oracle digest. Another 14,696 comparisons use the original Silk verification threshold of four representable steps only for finite nonzero results. Signed zeros and infinities must match exactly.

## Unicode strings

String methods use UTF-16 indices, including positions in the middle of a supplementary scalar. String iterators advance by scalar and retain isolated surrogates. [String intrinsics](string_intrinsics.silk) also cover raw templates, well-formedness, legacy HTML wrappers and detached method receivers.


[Normalization](unicode_normalization.silk) implements NFC, NFD, NFKC and NFKD with the shared Unicode 17.0.0 tables. Unpaired surrogates survive conversion. Long runs of unordered marks use stable counting sort. The [String methods](string_unicode.silk) use full case mappings, Greek final sigma and locale rules for Turkish, Azeri and Lithuanian. Embedders can install optional `VM.localeLanguage` and `VM.localeCompare` functions. When neither a hook nor an explicit locale or options are supplied, comparison uses NFC code point order. The built-in locale selector reads a string tag or the first entry of a locale array and performs no full BCP 47 validation.

The [Intl subset](intl.silk) provides decimal grouping and fraction rounding, Gregorian date patterns in local time or UTC, and cardinal, ordinal and range plural selection from CLDR 48. [The generator](generate_intl.py) reads pinned SilkJS locale and plural tables. Run it from this checkout with an optional path to the engine source directory. Decimal digits use Latin numerals. Currency, compact units, named time zones, date skeleton matching, format parts and the full ECMA-402 prototype surface remain incomplete. Explicit-locale comparisons use canonical decomposition, base letters, accent and case sensitivity. Locale-specific tailoring and the full Unicode Collation Algorithm remain outstanding.

To run both Unicode normalization conformance invariants, obtain [NormalizationTest.txt](https://www.unicode.org/Public/17.0.0/ucd/NormalizationTest.txt) for Unicode 17.0.0, then run these commands from the repository root.

```sh
silk --root silkjs --backend=llvm -O3 -o build/normalization-check silkjs/normalization_check.silk
build/normalization-check /path/to/NormalizationTest.txt
```

## Further execution coverage

The VM implements registered symbols, captured per-iteration identifiers, bound functions, common inheritance and super calls, labeled loops, try/catch/finally, stable array sorting, concatenation and padding, property enumeration and descriptors. The [React driver](../silkjs_react/) exercises them on the upstream production bundle. Full derived-constructor checks, private brands across inheritance, symbol descriptors, per-iteration destructuring and all abrupt completion cases remain incomplete.

[Regular-expression matching](pattern.silk) uses a native substring search for plain literals. The [Silk compiler](regexp/compile.silk) and [interpreter](regexp/exec.silk) handle groups, backreferences, lookaround, Unicode properties and Unicode sets on native and freestanding targets. JavaScript offsets count UTF-16 code units. The interpreter checks the VM instruction budget every 10,000 backtracking branches. A bounded cache retains up to 2,048 compiled patterns per VM and lends programs to active calls so replacement callbacks can reenter the engine.

The package exports compileRegExp and compileRegExp16 for encoded strings and UTF-16 slices, validateRegExp and loadRegExp for QuickJS bytecode, and RegExpExecutor for Latin-1 or UTF-16 matching. The [intrinsic tests](regexp_runtime_tests.silk) cover descriptors, lastIndex coercion, named groups and indices, custom exec and species callbacks, matchAll iterators, replacements, RegExp.escape, and allocation failures. As in the upstream Silk intrinsics, the generic flags getter reads unicodeSets before sticky, and test passes its original argument to an overridden exec. These two behaviors differ from Node 24.

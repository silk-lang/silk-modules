# SilkJS lexer, parser, source and bytecode locations

This package ports [the engine’s lexer, parser grammar, debug positions, source comments and extended UTF-8](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/engine/src). Use a local dependency on this directory and `import silkjs`.

## Lexical analysis

`Lexer.make(alloc, source, LexicalContext.script())` borrows immutable bytes. Use `moduleSource()` for strict module code and `jsonSource(extended)` for JSON or the QuickJS extended JSON grammar. `functionContext` derives a context for functions, arrow parameters and class initializers. The lexer never executes input.

- `next()` returns a token or a `LexError` with a byte offset, reason, detail and `message()`. [Token ordinals](tokens.vel) match QuickJS. Most punctuation uses the ASCII code. End of input is -86 and a literal NUL is 0. Token offsets are half-open. Call `SourceIndex.tokenStart(token)` to locate the first byte in both coordinate systems.
- `spelling(token)` includes delimiters and escapes. `value(token)` returns decoded identifier names, cooked strings or templates, or a regular expression body. `raw(token)` gives the string or template contents with template line endings normalized. Invalid tagged template escapes leave the cooked value absent. Escaped surrogate code units remain separate in extended UTF-8. `flags(token)` returns the unvalidated regular expression flags.
- An ordinary numeric token has a binary64 `number`. When `token.bigint` is set, use `lexer.bigint(token)` to materialize unsigned little-endian 32-bit limbs. Unary signs are separate tokens in JavaScript. JSON accepts signs as part of the numeric token.
- The parser controls `rescanRegExp(slash)` and `continueTemplate(closingBrace)`. A template separator of 36 indicates a substitution, 96 the final backtick. `save(token)` and `seek(position)` rescan under the current mode. `token.canInsertSemicolon()`, `peek`, `detectModule`, `skipParens` and `bracketAhead` support parser lookahead. Bracket scans use a separate cursor, cache nested spans of at least 16 tokens and stop after 255 levels.
- The lexer owns interned names and decoded literal storage. Copying a token preserves its references until the lexer drops. Constant atom IDs match QuickJS. Dynamic atom IDs are local to the lexer. JavaScript line comments update `lexer.sourceComments` automatically. As in the pinned engine, a line comment consumes U+2028 or U+2029 without setting the next token’s line-feed flag.

[Lexer tests](lexer_tests.vel) cover the upstream lexical cases, binary64 rounding boundaries, directives and nested lookahead. VM string and atom ownership, parser-specific fast paths, lazy function-body skipping and the separate QuickJS BigInt arithmetic library remain outside this package.

## JavaScript and module syntax

[The parser](parser.vel) accepts a borrowed source string and returns an owned syntax tree. The lexer retains decoded values and interned names. Keep the original bytes alive and immutable for the life of the parser. Parsing reads source without executing it or loading dependencies.

```vel
import silkjs as js { LexicalContext, ScopeInfo }
import std.io
import std.mem.allocator { AllocRef }

fn inspect(a: AllocRef, source: str) -> bool {
  p := match js.parse(a, source, LexicalContext.moduleSource()) {
    .Ok(v) => v,
    .Err(e) => { io.eprintln(e.message()); return false; },
  };
  tree := p.tree();
  root := tree[tree.len - 1];
  id := root.firstChild;
  while (id != js.NO_NODE) {
    io.println(p.span(id));
    id = tree[id].nextSibling;
  }
  info := match ScopeInfo.build(a, tree) {
    .Ok(v) => v, .Err(_) => { return false; },
  };
  return info.sites().len == tree.len;
}
```

- Use `LexicalContext.script()` for a script. Module mode enables static imports, exports and top-level await. `detectModule` implements QuickJS's shallow first-token heuristic. Select module mode explicitly when the host knows the source type.
- The [nodes](syntax.vel) use postorder allocation. `start` and `end` are half-open byte offsets. `op` carries a token ordinal or ASCII punctuation. `detail` contains an atom ID on identifiers, a `literals()` index on literal nodes and a `dependencies()` index on imports and reexports. Exports without a dependency use `NO_NODE`. For example, pass a literal token to `p.lexer.value` for its cooked string. Raw template segments remain available even for invalid tagged escapes.
- `dependencies()` deduplicates static requests by specifier, unordered attributes and evaluation or source phase. Slice `importAttributes()` with each request's `first` and `count`. `topLevelAwaits()` returns source offsets. Hosts may create a fresh `Parser.make` and use `parseProgramWith` to validate nonempty attributes through `ModuleAttributeHooks`. Rejection keeps the committed request and leaves the cursor on the closing brace.
- [ScopeInfo](scopes.vel) is optional. Build it on a complete tree to resolve identifier sites, declaration scopes, function frames and captures, including references before a declaration. Unresolved globals have `binding == NO_NODE`. This is a static analysis and does not model dynamic `with` or `eval` environments.
- `SyntaxError` carries a byte offset, one-based UTF-16 line and column, the actual and expected token kinds, and a message that survives parser teardown. For a custom nesting limit, set `parser.maxDepth` before calling `parseProgram()`. The default limit is 256 and the hard cap is 512 nested grammar calls. Parse a full program once per parser instance.

The grammar covers expressions, patterns, functions and arrows, classes, control flow and modules. This port produces source-level syntax and binding information. SilkJS bytecode generation, assembly, VM execution and debugger instrumentation remain separate work. The parser does not perform every ECMAScript early error check, including all declaration conflicts, invalid shorthand initializers outside patterns and module link errors. RegExp validation is left to a future RegExp compiler. The JSON lexer has no corresponding runtime value parser here.

## Parser validation and benchmark

[Grammar tests](parser_tests.vel) port the static restriction, import attribute, module request, template and parser cursor cases from the pinned Silk engine. They also check operator precedence, nested captures, debugger scopes, diagnostic lifetime and depth rejection.

[The corpus runner](corpus.vel) checks acceptance and tree links for the upstream engine scripts. With the same `modules` revision in the adjacent directory, run the following in Bash from the checkout root.

```sh
vel --root "$PWD/silkjs" -O3 --backend=llvm -o build/silkjs-corpus silkjs/corpus.vel
build/silkjs-corpus ../modules/silkjs/modules/engine/tests/silkjs/*.{js,mjs}
vel task bench silkjs both
```

The pinned corpus has 322 top-level sources totaling 1,075,771 bytes. All parse with 217,183 nodes. This measures syntax acceptance and structural invariants. It does not execute the files or compare bytecode. [The benchmark](bench.vel) runs 48 independent lexer and parser passes over 28,160 bytes. Each pass includes allocation, checksumming and teardown. It should report 9,600 tokens and 7,553 syntax nodes per pass.

## Locations and byte encoding

- `encode(codePoint, out)` and `decode(bytes)` implement QuickJS extended UTF-8, including isolated surrogates and shortest-form sequences of up to six bytes for 31-bit values. Use ordinary UTF-8 validation for user-facing text. Encoding returns zero on invalid values or insufficient space. Decoding returns the first value and byte count or `.None`.
- Pass only lexer-confirmed line comment ranges to `SourceComments.line(source, start, end)`. The stored byte offsets name the most recent source URL and source map directives. An empty or malformed recognized directive clears its previous value.
- `SourceIndex.build(alloc, source)` borrows immutable bytes and caches both coordinate systems every 256 bytes. `locateBoth(offset)` returns zero-based positions. Legacy locations count UTF-8 leading bytes and LF. ECMAScript locations count UTF-16 code units and recognize CR, LF, CRLF and both Unicode separators. The source must have fewer than 2³¹−1 bytes.
- `encodePc2Line(alloc, &mut index, mode, definition, positions)` returns an owned QuickJS PC2LINE table. Specify `.Legacy` for statement positions or `.Ecma` for call sites. `Pc2Line.make(table)` borrows the table. Reader `lookup(pc)` returns one-based coordinates, resumes on forward queries and restarts on backward ones. Use `FUNCTION_DEFINITION_PC` for the header. Missing or malformed entries yield (0, 0).

Run `vel task check silkjs both` and `vel task optimized silkjs both` from the checkout root. Tests use independent upstream table bytes. See [LICENSE.quickjs](LICENSE.quickjs). The VM, garbage collector, builtins, event loop and JavaScript runtime remain unported. [Registry resolution](../silkjs_pm/) and [compression](../compression/) are separate modules.

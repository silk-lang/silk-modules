# Silk stylesheet compiler

The [Vite plugin](../vite.mjs) uses this synchronous Node API to build
`app.vcs`. The output is the Silk [VCS1 rule tree](../../../css/README.md#compiled-sheets).
It can be passed directly to `css.CompiledSheet.decode` on a native host.
SILKCSS v9 readers require a separate build with the original Silk compiler.

From the Silk modules checkout, use the patched Silk compiler and Node 24.
LLVM also needs `wasm-ld` on PATH. Override either tool with `SILK` or `WASM_LD`.

```sh
sh ui_js/packages/compiler/build.sh direct
```

```js
import { compileStylesheet } from './ui_js/packages/compiler/compiler.mjs'
import { writeFileSync } from 'node:fs'

const { bytes, diagnostics } = compileStylesheet('.card { color: red }', { strict: true })
writeFileSync('app.vcs', bytes)
```

The singleton loads `SILK_CSS_WASM`, an adjacent `css.wasm` or
`build/wasm/direct/css.wasm`, in that order. Use `createCompiler(source)`
to isolate memory or choose a module, file URL, path or byte buffer explicitly.
The returned Uint8Array is independent of later compilations and memory growth.

Silk compiles the source, visits the resulting records for diagnostics and
font URL spans, and applies sorted edits to the VCS tree. A synchronous
`resolveUrl(url)` must return a string. Local names and unrelated CSS URLs
are left intact. The resolver cannot reenter the same instance. Each
diagnostic has a kind, feature and count. Strict mode throws an error with
`error.diagnostics` for unsupported features before any resolver runs.
Keyframe warnings alone allow a successful strict build.

The compiler accepts up to 64 MiB of UTF-8 input and 24 rule levels.
Selectors and values use the Silk CSS parser and are evaluated by the
consumer. Validation of property grammars, complex selectors, font source
hints and malformed CSS is partial. Invalid declarations skipped during CSS
tokenization may have no diagnostic. Selector diagnostics omit trailing
whitespace. Font descriptors and animation frames are metadata. Rendering
them depends on the consuming application.

## Verification

```sh
sh ui_js/packages/compiler/check.sh direct
sh ui_js/packages/compiler/check.sh llvm
node ui_js/packages/compiler/compare.mjs ../modules
```

Each check builds the guest, exercises the JS API and replays its output
with a native Silk executable. The last command requires the original modules
checkout at `f87d615`. It checks byte equality between Silk backends and
compares diagnostics with the upstream Wasm on three CSS fixtures and four
npm example stylesheets, trimming trailing selector whitespace.

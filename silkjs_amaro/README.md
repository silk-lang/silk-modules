# SilkJS Amaro

This optional module adds the synchronous TypeScript parser to SilkJS. It runs the actual SWC binary from Amaro 1.1.11 in the requesting WebAssembly realm. The first valid call compiles and instantiates the parser. Other calls in that VM reuse its instance and resolve the current linear memory after growth. The API returns JavaScript text and never executes the input.

## Build and test

Prepare [WAMR](../silkjs_wamr/) once. The second command packages the checked-in Wasm file into a static archive with Python 3, a C compiler and ar. No network access, Node installation, JavaScript package installation or extra data files at runtime are needed for this step.

~~~sh
python3 silkjs_native/prepare.py wamr
python3 silkjs_amaro/prepare.py
cd silkjs_amaro
silk run --backend=direct
python3 tests.py
silk run --backend=llvm -O3
python3 tests.py
~~~

[The embedding example](main.silk) accepts a local ES module as its optional argument. It disables guest filesystem access. See [the tasks](tasks.silk) for link flags. Add the following builtins in order to Runtime.buildWithBuiltins, plus the corresponding slots on every runtime turn.

~~~silk
var builtins: [2]Builtin = {
  { "", "", wasm.SOURCE },
  { "module", "stripTypeScriptTypes", amaro.SOURCE }
}
var realm = try wasm.Realm.open(a)
var ts = amaro.Parser.make(a)
var slots: [2]Extension = {
  { wasm.HOST, &mut realm },
  { amaro.HOST, &mut ts }
}
~~~

Both CommonJS and ESM reach the same method.

~~~js
import { stripTypeScriptTypes } from 'node:module'
const js = stripTypeScriptTypes('enum Answer { Yes = 42 }', {
  mode: 'transform', sourceUrl: 'values.ts', sourceMap: true
})
console.log(js)
~~~

The default mode strips erasable syntax, preserving executable token positions. Transform mode can emit JavaScript for enums, namespaces and parameter properties. Source maps are inline in transform mode. The diagnostics include the source snippet and the Node syntax error code. Full stack formatting, error class identity, exact validation text and the experimental warning differ. The Wasm ABI is scoped to the synchronous public API. The internal promise-based transform, callback finalization and raw bigint options are outside this module. Long-lived VMs retain objects and strings until teardown.

## Provenance and checks

- [PROVENANCE](PROVENANCE) records the release, licenses and SHA-256 hash of the unmodified upstream CommonJS distribution. [prepare.py](prepare.py) can regenerate the byte-identical [amaro.wasm](amaro.wasm) from that distribution with its optional --extract path. The file is the decoded Buffer payload without the JavaScript wrapper. Its expected SHA-256 digest is 79c79a0be6c92c7d8a1968cb1a7bed88737755d38d2b47ddfe4da5e51796a4e9.
- [bootstrap.silk](bootstrap.silk) adapts the synchronous wasm-bindgen imports and defaults from [Amaro](https://github.com/nodejs/amaro/tree/aa10506eb6115cbc7571237d6d1cfff20753ef9c) and the [TypeScript API](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/ext/node/internal/modules/typescript.js). See [LICENSE-APACHE](LICENSE-APACHE), [LICENSE-MIT](LICENSE-MIT) and [LICENSE.silkjs](LICENSE.silkjs).
- [reference.json](reference.json) is copied verbatim from the [upstream Node 24.22.2 golden cases](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/fixtures/typescript/reference.json). [tests.py](tests.py) follows the upstream typescript-smoke.cjs checks, running only its nine trusted executable cases in fresh VMs. It checks all 28 cases plus option getter order, a thrown getter, non-coercion, diagnostic context and absence of input execution.

# SilkJS WASI

The native SilkJS CLI installs `node:wasi` and `wasi` lazily. The adapter in
[wasi.js](wasi.js) follows the upstream runtime's `ext/node/wasi.js`. It
supports the `preview1` and `unstable` namespaces. The Silk provider implements
the 46 Preview 1 imports from `wamr/src/ext/wasi_host.silk`. The CLI uses
WAMR's memory brand and bypasses user-defined buffer getters.

Each instance owns an independent descriptor table. Descriptors 0–2 duplicate
the configured host descriptors, so closing a guest descriptor leaves the
original usable. Path calls use descriptor-relative traversal. Rights can
only decrease. Absolute links are rejected, and relative links are resolved
beneath the preopen with a 40-link limit. Socket calls validate arguments
and return the upstream errors because no socket handles are preopened.
For an embedded runtime, `Sessions.make(allocator, false)` disallows preopens.

Use trusted guest code. The Node API exposes process exit, signals and
blocking I/O. It does not isolate a guest from the host process. The
provider is implemented for 64-bit Linux and Darwin. Only x86-64 Linux has
been exercised here.

Run both the additional descriptor checks and the pinned original guests
from the repository root with a built native binary.

```sh
exe=silkjs_runtime/.silk-cache/out/silkjs-native
"$exe" silkjs_wasi/checks.cjs
python3 silkjs_wasi/tests.py "$exe" ../modules/silkjs/modules/runtime/tests
```

After editing the adapter, run `python3 silkjs_wasi/embed.py`. The native
runtime compiles this builtin on demand. Changes to the registration in
`silkjs_runtime/native_scripts.silk` also require a native image rebuild.

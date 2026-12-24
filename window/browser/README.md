# WindowHost in Chromium

The canvas host consumes the checked-in platform-window imports and key
tables. Silk uses the Wasm import module `env`. Instantiate with
`{ env: host.suspendingImports }`, call `host.attach(instance)`, then
await `host.promising('smoke_main')()`. For polling applications use
`host.imports` and `host.onWake`. See [test.cjs](test.cjs).

Run from the checkout root with Node.js, Playwright, Chromium supporting
JSPI and a recent wasm-ld for LLVM. Set `SILK`, `CHROMIUM` or `WASM_LD`
to select other executables.

```sh
sh window/browser/build.sh direct
node window/browser/test.cjs build/wasm/direct/window.wasm
sh window/browser/build.sh llvm
node window/browser/test.cjs build/wasm/llvm/window.wasm
```

Both backends passed [the shared smoke](../bridge/smoke.silk). The page
uses real animation frames, JSPI timeouts, ResizeObserver, composition
and pointer events, synthetic drops, and browser clipboard emulation.
Automation checks the host's internal clipboard state. It does not
exercise system clipboard permissions or real IME software.

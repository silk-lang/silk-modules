---
name: SilkJS original Node library host adapter
description: Read before porting internal/host members or natives for the embedded original Node library
---
Dec 17 (verify). Overview: silkjs-node-api-parity.md.

- Probe: for each `internal/*` id in `silkjs_runtime/nodelib/index.txt`, run `<exe> --expose-internals -e "require(id)"` and record OK or the error and first stack line. Progress: 220 OK (Dec 16) -> 294 of 491 (PR 103).
- Original host = `{...globalThis.__silkNative, rawOS, rawStd}` plus ~84 members bootstrap.js adds (`modules/silkjs/modules/runtime/runtime/bootstrap.js`). ext/ uses 264 distinct host members; ~180 come straight from the native layer (src/ext/*.silk, 63 files, 20k lines). Port each in `nodelib_port/host.js`, copying bootstrap.js where it is pure JS.
- Done in host.js (PR 103): errorStackState, privateSymbols (plain Symbols, NOT hidden from reflection yet: needs engine host-private names), bufferCodec, bufferOperation JS fallback, hasService, startupSnapshot, utilErrorMap, diagnostics, hideFrames no-op.
- Next blockers seen: timers need host.immediateEntry/immediate*, inspector_contexts needs inspectorNative, customization_hooks/cjs loader need host.loader, web/wasm, fs sync natives (fsSync).
- Engine bug fixed in PR 94: natives created with setField(name/length) break once Function.prototype's read-only name/length are materialized; define own properties instead.
- Quick gap finder: diff Reflect.ownKeys of every global and its prototype vs Node 24.

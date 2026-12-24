---
name: SilkJS Node compat harness progress
description: Read before picking the next SilkJS Node compat gap: merged fixes, remaining failures, pitfalls
---
Dec 17 (verify; overview in silkjs-node-api-parity.md).

- compat.mjs failures: 51 (Dec 16) -> 28 after PR 213. PRs: 201 path.win32/timers-promises/FileHandle, 204 debuglog + node:-only builtins (test, sqlite, sea), 207 fs.Stats via statx (silkjs_runtime/file_status.silk), 209 addAbortListener resist-stop, SubtleCrypto illegal ctor, MessagePort keep-alive (silkjs_clone/bootstrap.silk `sync()`; worker plumbing ports opt out via `MessagePort[Symbol.for('silk.detachPort')]`), 213 --eval builtin lib getters, CJS eval main as global script, Node's crypto wrapper.
- PITFALL: code in silkjs_clone/bootstrap.silk runs inside the concatenated core script where `telemetry` is in TDZ at load time; `typeof telemetry` throws there. Use hooks on exported objects instead.
- PR 215: fs keys equal Node 24's. Lazy builtins/fs_extra.silk; files.silk rethrows via `helpers.telemetry.uvError`.
- PR 219: `python3 silkjs_zlib/prepare_zstd.py` + `--cfg nodeZstd` (with prepare.py + `--cfg nodeZlib`) give Node-identical codec bytes. Compare against Node v24.22.3 (zstd 1.5.7 like the original); Node 24.24 ships zstd 1.6.0. With both cfgs: 75 of 93 compat pass.
- PR 222 (merged): require(esm) via `__silkRequireModule`. PITFALL: evaluating modules inside a native op breaks nested natives. Builtin ESM wrappers export `let` + syncBuiltinESMExports hook.
- PR 226: Error.stack/CallSite formatter is JS in silkjs_inspector/bootstrap.silk (V8 AppendMethodCall rules). Compat 70/93 default build. PITFALL: main CJS entry still leaks module/require/exports/__filename as globalThis props (bootstrap.silk ~352). Gap: V8 inferred names need a compiler debug-name field.
- Remaining: promise-combinators (native Promise in JIT work), vm-* realm cases (need real realms: context global lacks intrinsics, codeGeneration strings:false, microtaskMode afterEvaluate), domain, cjs-package-maps, error-stack-repeated-sites, esm-builtin-live-update, fork-eval-advanced-wire-interop, http-parser-detach-context, native-completion-checkpoints, rejection-time-domain, repl-builtin-global-lifecycle, require-synchronous-esm-async-rejection, tls-legacy-certificate-normalization.
- Still: fs async ops run sync inside setImmediate (no threadpool); [eval] stack paths show full cwd; Dirent carries a `stats` property Node lacks.
- Clear .silk-cache and ~/.silk/cache when switching silk releases.

---
name: SilkJS runtime performance and GC
description: Read before working on SilkJS runtime speed or memory (benchmarks, GC, promises)
---
Dec 17 (verify before relying on it).

- Until PR 126 the native runtime NEVER garbage collected. PR 126: allowlist `TRACED_HOSTS` in silkjs_runtime/runtime.silk (extensions holding guest values only via `vm.own` pins), llhttp pins its callback, `host.sqliteUsed` disables GC only after sqlite/storage ops, turn() collects when live objects double (min 262144). A new extension that stores raw `Value`s must pin them with `vm.own` before being added to the allowlist.
- GC runs at turn boundaries (and since PR 283 also in-turn at back-edge Jumps under conditions); object ids are not relocated (free-list), locals/frames are compacted.
- Promises are a JS prelude (silkjs/promises.silk), about 40-70x slower than Node for await/then loops (200k awaits 1.6 s vs 38 ms). Native Promise is a target.
- Measure: `python3 benchmarks/differential/run.py silkjs_runtime`.
- syntax-error-positions-smoke failed on main Dec 17 (Label vs Identifier message), not GC related.

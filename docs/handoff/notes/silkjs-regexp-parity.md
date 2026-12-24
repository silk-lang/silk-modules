---
name: SilkJS RegExp parity
description: Read before SilkJS RegExp work in silk-modules: status, benches, pitfalls
---
Dec 16-17 (verify, things move).

- PR 30 (merged cb8a507): RegExp Test262 610 -> 24. Remaining 24 are VM-wide (getter `get ` names, $262.createRealm, global descriptors), not regex code. Most of the 610 were artificial: regex backtracking was charged 10,000 VM steps per poll; now 1 per poll, as QuickJS does. Regex literals are compiled at parse time for early errors (parser.silk validRegExp).
- PR 49 = perf: executor pooling, cached keys, last-long-subject cache keyed by string id + `Strings.sweeps`, specialized greedy runs, literal skip on greedy backtrack. Exec loop on 1 MB string 862 ms -> 45 ms (original 15).
- Speed baseline: V8 RegExp bench (base.js + regexp.js, 4 fixed iterations like modules scripts/v8bench.py FIXED_RUNNER): Silk LLVM -O3 1.05 s vs original silkjs-engine 0.14 s at the time. Macro bench/macro/regexp.js: 15 ms vs 7 ms.
- Simple Silk JS runner for benches: tiny package with silkjs dependency that parses, compiles, runs with `vm.limit` raised (VM.new, vm.run, vm.output). The Test262 runner keeps the 20M step limit, so it cannot run benches.
- PR 102: jump-table `match` dispatch in regexp/exec.silk, CHAR_I runs, search prefix restarts without a frame, HINT_HEAD_RUN (=16, kind mask now 15; plan.silk sets it, validate.silk checks it), Strings.length16 cache, word-compare interning. Micro cases within 1.15x of the original or faster; V8 bench 9.2G vs 1.9G instrs, rest is interpreter/readSlow/interning.
- PR 117 (OPEN at handoff): regex-side V8 bench costs (subject conversion, Cache.acquireKeyed memo, patternMethod dispatch, patternFresh result fields, direct lastIndex read, split fast path only for undefined/number limit). On main f40c8bb + Silk 715: main 9.35G, with PR 8.48G. Rebase on latest main, re-measure, merge when CI green.
- Profiling inside a function: callgrind --dump-instr=yes plus a script mapping addresses to objdump of the relinked binary (PIE, subtract base = first counted addr - nm addr).
- Main moves fast: diff Test262 failure lists against a runner built from a `git worktree` of origin/main.
- Original engine release build: install the original Silk toolchain per silk-toolchain.md, then `$ORIGINAL_SILK build --release` in modules/silkjs/modules/engine (about 2.5 min).

---
name: SilkJS Test262 runner and corpus
description: Read before running full Test262 on the SilkJS port or touching silkjs_test262
---
Learned 2026-12-16 (verify before relying on it).

- Inputs: tc39/test262 at d53ebc8b (git clone works), QuickJS 7d1c13c5 for test262.conf / test262_errors.txt (unmodified). Make a run dir with a `test262` symlink and the conf.
- Build: `cd silk-modules/silkjs_test262 && silk build --backend=llvm -O3` (seconds; needs cfg silkjsNativePrelude, set in tasks.silk).
- The stock runner aborts the whole run on a harness include error or crash. Use `python3 corpus.py RUNNER -c test262.conf -o out.json -j 3`; it chunks, bisects crashes, caps 4 GiB per process. Some tests (staging/sm/String/replace-math.js) eat >12 GB without the cap. `-j 4` OOMs a 16 GB container; use 3. Full run takes about 4 minutes.
- `--diff a.json b.json` finds regressions. Per-owner failure lists (Dec 16/17 snapshot) were in the project's shared folder (large files, not copied); see ../migration/test262-failures-by-owner.md for the summary.
- Original Silk engine target: 52,666 executed, 19 known failures. PR 23 state: 37,856 pass of 52,623; after PR 70: 41,252 pass.
- Per-realm native intrinsics: PR 70. VM.createRealm, natives tagged with realm in Value.number (callback bit + 2*realm). Still shared across realms: JS-prelude built-ins (Map/Set/Promise/iterator helpers), so e.g. Iterator error-from-correct-realm tests still fail. Re-evaluating preludes per realm broke #private brands; don't repeat it.
- Quick realm check: loop `runner -c test262.conf -f TEST` over a list of files that grep createRealm (exit code = pass/fail).

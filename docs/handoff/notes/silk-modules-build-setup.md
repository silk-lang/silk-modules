---
name: silkjs-native build and runtime checks
description: Native libs, SIMDe workaround and check scripts for the combined silkjs-native runtime
---
Learned 2026-12-16 (verify before relying on it).

- Native libs, from the silk-modules root: `python3 silkjs_native/prepare.py -j 4 openssl wamr amaro` and `sh silkjs_http2/prepare.sh`.
- If the SIMDe download in prepare.py fails (codeload.github.com blocked): `git clone https://github.com/simd-everywhere/simde`, fetch 71fd833d9666141edcd1d3c109a80e228303d8d7, then `git archive --format=tar --prefix=simde-<sha>/ <sha> | gzip -n -6 > build/native/wamr.tar.gz`. This reproduces the pinned sha256 exactly. Rerun prepare for wamr.
- `apt-get install libzstd-dev` is needed to link. Tests expect Node 24 as the peer. Get Node 24 from nodejs.org/dist/latest-v24.x and set `NODE` and `PATH`.
- Build: `cd silkjs_runtime && silk build --target silkjs-native --backend=direct|llvm -O3` (seconds). Output is `.silk-cache/out/silkjs-native`; copy it aside before building another variant.
- Checks: `sh <name>_tests.sh <exe> ../../modules/silkjs/modules/runtime/tests` for web, module, http2, network, process, startup, test_runner, worker, typescript.
- EventSource 12 s timeout under load was load noise (0.7 s idle optimized), recorded in PR 10.

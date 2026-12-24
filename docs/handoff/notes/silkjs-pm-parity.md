---
name: SilkJS package manager parity
description: Read before working on silkjs_pm in silk-modules: layout, reference build, harness, perf state
---
Dec 16-17. Verify before relying on it. Status: at parity.

- silkjs_pm is a file-by-file translation of the original Silk `silkjs/modules/pm/src`: `silkjs_pm/pkg`, `npm`, `host`, `cli.silk`; `silkjs_pm/network` (NativeHttp + OpenSSL digest, links -lssl -lcrypto). PR 91. Each Silk file names its original Silk source; the original is the spec.
- Tests are `test` blocks: `silk test --root silkjs_pm silkjs_pm/tests.silk` (147) and `cd silkjs_pm/network && silk test` (5). Root tasks.silk special-cases silkjs_pm in runWithArgs to run these for check/optimized.
- Reference binary: the original Silk 0.1.0-dev.119+69cd26ea5991 (silk-toolchain.md). `cd modules/silkjs/modules/pm && $ORIGINAL_SILK build --release` gives `modules/build/x86_64-unknown-linux-gnu/release/pm`.
- Port binary: `cd silkjs_runtime && silk build --backend=llvm -O3` gives `.silk-cache/out/silkjs`.
- Harness: `python3 silkjs_pm/parity/run.py --port <silkjs> --ref <pm>`: 26/26 match. Real 263-package npm install: identical sjs.lock and tree.
- Perf: cold CPU equal (~1.2 s user) after SHA moved to OpenSSL via `pkg/digest.accelerate`. No-lockfile install 0.36 vs 0.35 s after SWAR string scan in pkg/json_walk (PR 259).
- Memory: compare like for like. With HTTPS_PROXY set the original Silk pm makes ONE request at a time even with NO_PROXY=*. Run both with `env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy`: both then use 64 sockets. Ref 197 MB, port 210 MB after takeBody (vel PR 20) + mallopt thresholds in network/cli.silk. Cross-module calls are not inlined: inline SWAR/bit math by hand in hot loops.
- install_tests buildsRepositories timing fixed in PR 266 via Downloader.pending. Several tests use fixed /tmp paths, so concurrent test processes collide.
- `silk task check` can report success from a stale build; `rm -rf build/silkjs_pm` first.

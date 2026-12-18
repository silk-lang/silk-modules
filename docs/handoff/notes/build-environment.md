---
name: build-environment
description: Read before trying to build vel or vel-modules in a cloud container
---
Historical (Dec 16). Since PR 13 the port lives on vel-modules `main`; the `port-module-parity` branch and `local-package-resolution` vel branch below are superseded. Install the latest vel release instead (see ../HANDOFF.md).
- Migration work lived on vel-modules branch `port-module-parity` (c215f7c on 2026-12-16), not main. Its README pinned the compiler to vel branch `local-package-resolution`.
- Building vel needs a seed compiler from releases.silklang.org. Sandboxes that block that host (and the GitHub Actions artifact host blob.core.windows.net, and `gh release download`) cannot build. No vel binary is in the repos. Allow releases.silklang.org in the network policy.
- Confirmed 2026-12-16: a container that could reach releases.silklang.org built the compiler and ran the X11 checks. The stock `tools/build-vel.sh` failed there; the working bootstrap steps are in [vel-modules-build.md](vel-modules-build.md).
- Recipe used for the `local-package-resolution` tip (671aa3c), about 10 min: the 363 seed and release 364-45dbae84dc08 cannot compile the tip directly. Install release 364 (`VEL_HOME=... sh install.sh --release 364-45dbae84dc08`), use it to build the commit 5 before the tip (index 74 of `git rev-list --reverse 45dbae8..671aa3c`), use that to build the tip, then `tools/build-vel.sh <that binary>`. `vel build --target silkjs-native` then takes seconds.
- silkjs-native deps: `python3 silkjs_native/prepare.py openssl amaro` and `sh silkjs_http2/prepare.sh` work; `apt-get update && apt-get install libzstd-dev` is needed. The WAMR step fails if codeload.github.com (SIMDe archive) is blocked. Workaround for non-Wasm tests: apt `libsimde-dev` is too old, so build WAMR via prepare.py's functions with `WASM_ENABLE_SIMD=0` and `WASM_ENABLE_SIMDE=0`. Real Wasm SIMD checks need that host allowed.
- Cluster round-robin fix is vel-modules PR 7. Verified on the real CLI 2026-12-16: cluster.cjs and cluster-transport-smoke.cjs pass on Direct and LLVM at -O0 and -O3.

---
name: Original Silk toolchain in cloud containers
description: How to install the original Silk and build the original modules for side-by-side comparison
---
Worked 2026-12-16.

- `sh tools/install-original-silk.sh` installs the version `modules/silk.toml` pins (0.1.0-dev.119+69cd26ea5991) to `~/.silk-original`. The comparison tools look for `~/.silk-original/bin/silk`, or `$ORIGINAL_SILK`.
- `$ORIGINAL_SILK use` (the tool's own downloader) fails behind an HTTPS proxy with a TLS "UnsupportedProfile" error. Install another version by setting `ORIGINAL_SILK_RELEASE` for the script.
- System clang 18 links fine (README asks for LLVM 22). `cd modules/lib/css && $ORIGINAL_SILK build --package css-layout-test-harness` takes 6 s; output in `modules/build/x86_64-unknown-linux-gnu/dev/`.
- The current Silk: `sh silk/install.sh --release <id>` (or `--latest`), then `silk task check layout direct` and the harness in `silk-modules/layout/harness` run in seconds.

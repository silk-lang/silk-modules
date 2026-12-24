---
name: Original Silk toolchain in cloud containers
description: How to install the original Silk and build the original modules for side-by-side comparison
---
Worked 2026-12-16.

- `SILK_HOME=/home/user/silkhome SILK_CHANNEL=dev sh silk/install.sh` installs the latest dev the original Silk (curl to GitHub releases works).
- `$ORIGINAL_SILK use` (the tool's own downloader) fails behind an HTTPS proxy with a TLS "UnsupportedProfile" error. Get the version `modules/silk.toml` pins by hand: `curl -fsSL -o s.tgz "https://github.com/silk-lang/silk/releases/download/v<ver>/silk-<ver>-x86_64-unknown-linux-gnu.tar.gz"` (URL-encode `+` as `%2B`), untar, and move the top directory to `$SILK_HOME/toolchains/<ver>`. Pinned: 0.1.0-dev.119+69cd26ea5991. Alternative: `SILK_RELEASE='v0.1.0-dev.119+69cd26ea5991' sh silk/install.sh`.
- Export `SILK_HOME` and put `$SILK_HOME/bin` on PATH, or the tool looks in ~/.silk and says the version is not installed.
- System clang 18 links fine (README asks for LLVM 22). `cd modules/lib/css && $ORIGINAL_SILK build --package css-layout-test-harness` takes 6 s; output in `modules/build/x86_64-unknown-linux-gnu/dev/`.
- Vel: `VEL_HOME=/home/user/velhome sh vel/install.sh --release <id>` (or `--latest`), then `vel task check layout direct` and the harness in `vel-modules/layout/harness` run in seconds.

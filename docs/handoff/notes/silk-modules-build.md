---
name: silk-modules build setup (historical)
description: Historical bootstrap of the legacy port branch; X11 headless checks still apply
---
Learned 2026-12-16. The bootstrap part is historical: main now builds with released compilers (`sh silk/install.sh --latest`).

- The old `port-module-parity` branch needed silk branch `local-package-resolution` (671aa3c). Bootstrap: seed with release `364-45dbae84dc08`, build an intermediate commit (d36110b), then the tip. Build command: `<seed> --no-cache --stdlib stdlib --root compiler/src --backend=llvm -O2 -o out compiler/src/main.silk`. Put the result at `build/release/silk` in the checkout so it finds its stdlib.
- X11 checks run headless with `xvfb-run -a`. Example: `xvfb-run -a silk run --target loom-devtools -- --check`, `xvfb-run -a sh loom/check native devtools embedded --check`.
- Loom DevTools caret editing fix: silk-modules PR 9.

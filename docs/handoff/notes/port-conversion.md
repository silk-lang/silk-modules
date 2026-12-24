---
name: Port conversion to modern syntax
description: Historical: how the legacy-syntax port was converted and landed on vel-modules main
---
Done 2026-12-16.

- vel-modules PR 13 carried the whole `port-module-parity` port (tip fe95af7) converted to modern Vel syntax, with main merged in. MERGED Dec 16 21:39 UTC with CI green on both backends (main 1834d06).
- New work branches from vel-modules `main`. Legacy-syntax commits on `port-module-parity` after fe95af7 would need converting.
- Converter: vel branch `claude/project-thread-3apzrf` (60ab9e5) = Phase 1 dual-syntax compiler (3df74c5) merged with `local-package-resolution`, with `vel migrate` extended for vel.toml packages, generic instantiation replay, `--cfg=` and `--target=`. Build it with the 026be13 compiler as seed (`--backend=llvm -O2`, compiler/src/main.vel; skip lsp). Use it only for `migrate` (very slow at `vel run`). Run: `ulimit -s unlimited; vel migrate --no-fmt --stdlib <its stdlib> [--target=..] [--cfg=..] .` from the repo root, about 9 minutes; repeat until no edits, then sweep with all cfg flags and macOS, Windows, wasm targets.
- Results with release 687 on Linux: `vel task check all`, `optimized all`, `render all`, `bench all` pass on Direct and LLVM; `vel task example` passes.
- Not built anywhere at the time: macOS-only code (Metal, AppKit, AccessKit macOS).

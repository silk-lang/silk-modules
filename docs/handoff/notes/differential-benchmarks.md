---
name: Differential benchmarks against the original Silk
description: How to measure a subsystem's Silk vs the original Silk performance (parity "similar performance" bar)
---
Set up 2026-12-16/17 (silk-modules PR 45). Verify before relying on it.

- Harness: silk-modules `benchmarks/differential/` (README.md explains method and suite interface). `python3 benchmarks/differential/run.py <subsystem> --cpu 2` refreshes results/<subsystem>.json and regenerates RESULTS.md. Needs `silk`, `silk` (the original Silk v0.1.0-dev.119+69cd26ea5991 via silk/install.sh with SILK_RELEASE) and a silk-lang/modules checkout at ../modules (f87d615).
- "Similar" = better Silk backend at or below 1.10x the original Silk; faster at or below 0.95x. Each subsystem's work should end with its suite refreshed.
- Silk UI suites (silkui.py, ui_js.py, xbench): see silkui-benchmarks.md.
- First pinned run (Dec 16, 4-core Xeon VM): slowest areas were SilkJS engine (all 94 workloads slower, microbench up to thousands x), SilkJS runtime (19/25 slower, promise chains ~54x), React 3.8x, SVG 8/9 slower (up to 38x), fonts 17/37 slower, SQLite via runtime 4.5x. CRDT, codecs, HTTP parser, Loom, ui_web faster. Many of these have since been fixed; rerun for current numbers.
- silkjs-native LLVM link failure (ld.lld cannot find system libs) was a release 687 bug; fixed in 690. Runtime suites have both backends since silk-modules PR 105 (Dec 17).
- Silk silkjs needs `--max-steps` for long scripts ("VM execution limit reached"); the default limit is itself a parity gap.
- CI (PR 45): `plan` job runs `silk task ci-plan`; test/fonts/loom/packages gated on core, terminal on ghostty. `benchmarks.yml` runs light suites weekly/manually.

---
name: Silk UI benchmarks against the original Silk
description: Read before benchmarking Silk UI (ui-bench, xbench) in Silk vs the original Silk: builds, gotchas
---
Dec 16-17. Verify before relying on it.

- The original Silk ui-bench: `cd modules/silk-ui && $ORIGINAL_SILK build --release --manifest-path modules/bench/silk.toml` (2.5 min) -> modules/build/x86_64-unknown-linux-gnu/release/ui-bench. Its stylesheet fixtures were stale: regenerate with `node modules/bench/scripts/compile-stylesheet.mjs` (from silk-ui/modules) before building. showcase::animate still fails (showcase.sheet has no generator in the repo).
- Silk ui-bench: `cd silk-modules/silkui/bench && silk build --target ui-bench --backend=llvm -O3`; must run with cwd silkui/bench. Paired runner: `taskset -c 3 python3 benchmarks/silkui_uibench.py --modules ../modules` (about 20 min). Notes: benchmarks/SILKUI.md.
- Some Silk ui-bench workloads do unequal work (precomputed layout.Style, fixed text measurements in tree workloads). Read ratios per workload with that in mind. Stylesheet rows go through Styled since PR 230 (silkui-uibench-styled.md).
- xbench silk-direct in the monorepo: template silk.toml.in uses git pins; write silk.toml with path deps instead. The original Silk's downloader fails TLS behind a proxy: curl Dawn into a dir and set SILK_ARCHIVE_MIRROR="https://github.com/google/dawn/releases/download/=file:///<dir>/". Needs apt libwayland-dev libxkbcommon-dev wayland-protocols. app.sheet: in apps/react/web npm ci, copy silk-ui/modules/js/packages/{core,react,vite} into node_modules/@silkui/, `SILK_PACKAGES=1 VITE_XB_SCENE=feed npx vite build`.
- silk-direct (Silk port of silk-direct) lives in silkui/xbench with runner/xbench_silk.py overlay on the unmodified upstream runner. silk-loom builds on top (engine.silk split).
- Differential harness suites silkui.py, ui_js.py and xbench.py; xbench.py builds silk-direct and silk-direct itself (PR 121).
- PR 92: silk-direct paints scrollers in uiScene scroll groups. Plan: new app silk-silkui on engine.silk using Styled.adoptCompiledSheet/setClasses + Shaping.frame + ScenePainter.paintReplaying (pattern: Replayer in silkui/window_host_tests.silk); switch silk-direct onto ScenePainter and rerun xbench.
- PR 177: silk-direct calls TextSystem.trim; churn empty mem flat ~277 MB (the original Silk 183-217). Churn memory still a gap.
- PR 231: Tree.scrollTo lazy for plain trees (Node.pendX/pendY, Tree.placed/settleScroll); scroll_by 56 ns vs the original Silk 90.
- PR 251: xbench churn first paint was startup filling 2x68k-slot node pools (121 MB). engine.pool<T> uses allocZeroed; Tree.make clears only live slots. churn first paint 18 ms (the original Silk 13-17; Dec 18 summary: 17 vs 13 ms), base mem 15 MB (the original Silk 33). Never prefill big fixed pools; keep them calloc-backed.
- ui-bench trees::Propagation: the original Silk's steady state is a no-op (bug, see silkui-uibench-styled.md). Compare against the original Silk's first step (`ui-bench --iterations 1 NAME`).
- PR 235: ui-bench Inline + Propagation style through Styled/Shaping (silkui/bench/propagation.silk).

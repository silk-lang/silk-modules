---
name: SVG parity work
description: Read before SVG work in silk-modules: how to run the original Silk renderer as an oracle
---
Dec 16-17 (verify before relying on it). Status: at parity.

- Original Silk toolchain: see silk-toolchain.md (pinned 0.1.0-dev.119+69cd26ea5991).
- Original SVG CLI: `$ORIGINAL_SILK build --manifest-path lib/svg/svg-render-test-harness/silk.toml --release` in modules (55 s) gives `build/x86_64-unknown-linux-gnu/release/svg-render-test-harness`. Same flags as the Silk `build/svg-render-test-harness-<backend>` (built by `silk task svg render <backend>`).
- External repos can be fetched with plain git (`git fetch --depth 1 origin <sha>`) even when codeload.github.com is blocked. w3.org downloads work.
- Corpora pinned in modules `lib/svg/modules/tests/suites.lock.json`: resvg 91455ee (1,769 SVGs under crates/resvg/tests/tests), W3C SVG 1.1 suite 20110816 (526 SVGs), WPT ce5ca39.
- Oracle tools: `svg/render_harness/differential.py` (the original Silk vs Silk pixels; `--silk`, `--checkout`, `--corpus`, `--time`), timing `svg/render_harness/bench_compare.py`, GPU `svg/gpu/bench/compare.py`. GPU suite needs `silk task graphics prepare` + apt mesa-vulkan-drivers, `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json`.
- The port's own gates (663 manifest cases) are reftests rendered by the same renderer, so they do not prove parity; always compare against the original.
- Final Dec 17 (PRs 108, 139, 148, 191, 218 merged, main d22891c): SVG renders through the graphics vector backend (svg/vector.silk). resvg 1,748 same / 3 within 1px, W3C 520 / 5, local fixtures 1,310/1,310, GPU 650/650 exact. CPU llvm: 9 of 11 bench workloads <=1.1x the original Silk; masking 1.16-1.22x and tiger 1.09-1.12x under fresh-state protocol (fewer instructions than the original Silk, rest is glibc trim/refault of per-render heap; with retained svg.RenderScratch they are 0.81x and ~1.0x). Direct backend 1.2-1.7x. Open: Mac/physical GPU checks (item 15).
- Silk release 690 had a direct -O3 f32 table-load miscompile, fixed by vel PR 28; silkui/live_svg_tests.silk uses module-constant tables as a workaround (can go now).

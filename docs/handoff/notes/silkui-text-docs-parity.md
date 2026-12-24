---
name: Silk UI text service and docs parity
description: Read before comparing silkui text (ui-text) or loom/guide docs apps with the original Silk
---
Dec 16-17 (verify). Status: at parity; Silk 3-4x faster than the original Silk in all ui-text-bench modes.

- Upstream text service = modules/silk-ui/modules/text (ui-text). Port = silk-modules silkui/text*.silk, notes in silkui/TEXT.md.
- Oracle: in modules, `$ORIGINAL_SILK build --manifest-path silk-ui/modules/text/tools/cli/silk.toml` (17 s) and `$ORIGINAL_SILK build --release --manifest-path silk-ui/modules/text/tools/bench/silk.toml` (40 s). Silk: `silk build --backend=llvm -O3 --target ui-text-cli|ui-text-bench`. Compare with `python3 silkui/text_compare.py --modules ../modules --cli|--bench SILK SILK` and `--corpora` (9 shaping corpora x 3 widths; all 978 agree after PR 181).
- Chrome check: `CHROMIUM=/opt/pw-browsers/chromium node silkui/browser/text/check.cjs <silk ui-text-cli>`.
- PR 29: text-transform uses the original Silk's Unicode tables (silkui/text_case.silk; importing `silkjs.unicode_case` is refused, only the package alias can be imported); font discovery follows file symlinks like the original Silk.
- Docs apps: upstream silk-ui/docs (site, live, shots, examples) map to silk-modules loom/guide (README lists remaining differences). Guide Wasm builds need Silk release 691+.
- Original site oracle: in modules, `$ORIGINAL_SILK task --manifest-path silk-ui/docs/silk.toml build-site` (~9 min cold) writes silk-ui/docs/dist. Needs `apt-get install libx11-dev libxkbcommon-dev libwayland-dev wayland-protocols`; the original Silk's downloader fails TLS on Dawn behind a proxy: curl the archive and point lib/native/modules/gpu/webgpu/sys/silk.toml's linux url at `file:///...` locally (do not commit). Serve dist with `python3 -m http.server`.
- PR 50: ported the original site shell into loom/guide/site. PR 64: demos mount inline (shadow root, loom/guide/host.mjs). Window examples on WebGPU canvas: PR 277 (loom-guide-shots.md).
- Guide checks: `sh loom/guide/site/build.sh direct|llvm ../modules/silk-ui/docs` then `node loom/guide/{browser_tests,live_tests,site/tests}.cjs BE`. In CI Loom jobs.
- Browser window host: PR 89, silkui/web (main.silk counter, app-host.mjs runApp, test.cjs). Build wasm with root tasks.silk target `ui-web-window`; `silk --root . --target wasm32` has no package resolution, and importing the root package alias pulls in std.os. Silk compiles imported items lazily, but impls eagerly: gate X11 bits with `static if (Target.os != TargetOs.Freestanding)` (gated imports must sit in the top import header, else V0006). Anything new that imports silkui.transport/pool from roots breaks the Wasm build; CancellationToken lives in silkui/cancel.silk for that reason.
- Headless Chromium loses the WebGPU instance once a canvas is configured and screenshots of WebGPU canvases come out white: run headful under xvfb-run and read frames back from the canvas texture (COPY_SRC, mapAsync after submit).
- PR 171: TextSystem.trim, GlyphStore/MaskCache release. PR 255: fallback uses fonts.NominalGlyphs. ui-text-tests (not in CI) failed code 11 on main from live SVG since 8ce7fd6 (check).
- Loom native check locally needs `apt-get install mesa-vulkan-drivers libvulkan1`, `VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json`, `sh gpu/prepare.sh`, else exit 80 "GPU error 0".

---
name: Silk UI JS bridges parity
description: Read before work on ui_js Node/embedded/web/WebView bridges, @silkui/vite dev server or SILKCSS
---
Dec 16 (verify).

- Setup: Node 24 tarball from nodejs.org. `silk task ui-packages ../modules` (needs ../modules checkout at f87d615) installs the pinned npm workspace into build/ui-packages/<rev>/js and runs every starter/app on Direct and LLVM; ~10 min. Needs release 691+.
- Request codes in ui_js/node/lib.silk are a flat namespace (153 = WebViews, 154 inspect, 155 = SILKCSS to VCS1); check `grep -n "code =="` before picking one.
- Node adapter routes the app's console output to stderr (stdout is the framed pipe).
- PR 37: `--dev PORT` dev server client (ui_js/node/dev.mjs, check ui_js/app/dev-test.mjs) and legacy SILKCSS conversion (`ui_js.legacySheet`).
- Divergence: upstream `js/node` runs ui-js on the SilkJS runtime in-process; the port's Node host spawns real Node 24 by default. The port's embedded core (ui_js/core.js, ~7k lines) is a rewrite of upstream packages/core/src/index.js (~19k lines); npm bundles still use upstream core.
- PR 51/65: `SILK_UI_JS_RUNTIME=/abs/silkjs-native` runs the Node host on SilkJS; `sh ui_js/node/silkjs-check.sh <exe> direct|llvm`. Still Node-only: Vite dev server and --image. Browser host loads SILKCSS via Wasm export legacy_stylesheet.
- WebView macOS: PR 74 ports WKWebView backend (ui_webview/bridge.silk, upstream bridge.m verbatim). Mac run pending: `python3 ui_webview/native_test/check.py --hardware` (item 15). Plain `silk -c file.silk` does not resolve silk.toml packages; use tasks.silk addTarget with .targetTriple for cross objects. ui_js/window still uses HeadlessWebViews.

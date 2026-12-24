# UI WebView for Silk

This package ports [the Silk UI WebView API](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/webview) for Linux. It implements the upstream Linux backend, which records page state and input in memory. It performs no network access, loads no remote pages and executes no page scripts. It also carries the upstream macOS WebKit backend, described [below](#macos-webkit).

## Host API

Add `ui_webview = { path = "../ui_webview" }` under a neighboring package's dependencies. Import `WebViewHost` together with the concrete `HeadlessWebViews`. Create a host with `HeadlessWebViews.make(a)`, then call `open(id,WebViewOptions.make(window,url))`. The ID is chosen by the caller. A new view stays hidden until its first `place`. Placements describe bounds and clip in logical points and the device scale. Unchanged placements have no effect.

[Commands and options](types.silk) borrow string arguments until the call returns. All retained text, log entries and queued events are owned by the host. Drain with `takeEvents` into a caller-owned vector. This appends in FIFO order in one operation. Use `close` to release the record immediately. Closing twice is harmless. `send` reports `InvalidView` for closed views. The [headless implementation](headless.silk) supports all 25 commands, including these backend-specific behaviors.

- Navigation and inline HTML extract a literal title. Back, forward and reload preserve inline titles. When navigation approval is enabled, answer the request number on the event. Stale answers have no effect.
- Pointer and keyboard commands append to the input log. Focus changes and new windows can be simulated. Snapshots identify the document. Screenshots return an opaque white RGBA image at the requested device size.
- Evaluation and element commands report negative results. Find returns zero matches. Opening developer tools reports `Unsupported`. Audio and color scheme changes have no effect in this backend.

[WireViews](wire.silk) wraps a host with shell operations 40 through 43 for open, close, command and data clearing. Operation 44 toggles the binding's shown flag in the window host. It parses command fields directly from U+001F-separated text and preserves arbitrary trailing data. It emits all 21 event codes and encodes screenshots directly into the output buffer. [The desktop JS host](../ui_js/window/webviews.silk) transfers screenshot buffers to the VM directly, avoiding base64 conversion. It uses the layout's bounds and visible clip for placement.

## macOS WebKit

[BridgeWebViews](bridge.silk) (alias `MacWebViews`) drives one `WKWebView` per view through the C ABI in [native/bridge.h](native/bridge.h). The Objective-C side, [native/macos/bridge.m](native/macos/bridge.m), is the upstream file unchanged. Each view is a native child of a [window bridge](../window/bridge/) window, drawn over the Silk UI at its placement and clipped to it. Events wake the window's `nextEvent`, so drain `takeEvents` after each turn. `NativeWebViews` is `MacWebViews` on macOS and `HeadlessWebViews` elsewhere. Away from macOS the bridge calls do nothing and `open` reports `Unsupported`.

The [window smoke](native_test/main.silk) ports the upstream native test: a data: page loads, the view follows placements and a resize, scripts and promises evaluate, the agent snapshot has refs, clicks and fills arrive as trusted input, and screenshots return device pixels.

```sh
python3 ui_webview/native_test/check.py             # any host: compile for arm64 and x86_64 macOS
python3 ui_webview/native_test/check.py --hardware  # macOS 14+ desktop session: link and run
```

CI runs the cross-compile. The hardware run has not been done yet.

## Page agent

The original [page-side script](agent/agent.js) is embedded by `python3 embed.py`. A browser backend can inject `agentScript()` at document start. [Agent helpers](agent.silk) construct snapshot, locate and focus-for-fill calls. Only refs consisting of a lowercase e followed by ASCII digits are accepted. Returned strings, positions and errors use Silk's JSON parser.

## Verification

Run the following here. The optional page-agent check needs existing Playwright and Chromium installations. It opens the local fixture with Chromium, compares its snapshot with the upstream golden, and clicks and fills content in scrolled pages, frames and shadow roots. This tests the page script independently of the headless backend.

```sh
silk run --target tests --backend=direct --cfg allocChecks -O3
silk run --target tests --backend=llvm --cfg allocChecks -O3
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node agent/test.mjs
```

[The Silk checks](tests.silk) adapt the upstream headless, wire and agent suites and add duplicate ID handling, repeated close, stale replies, inline title history, signed scrolling and exact base64 output. The [JS window suite](../ui_js/window/webview_tests.silk) tests shell delivery, promises and typed screenshot readback. Comparative performance against the original Silk has yet to be measured.

[The Node host](../ui_js/node/README.md#webview) also uses this package and provides an optional offline Chromium backend for live page operations. Run its npm application check separately from the standalone page-agent tests.

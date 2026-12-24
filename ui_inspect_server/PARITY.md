# Inspector parity with the original Silk

This table compares the Silk inspector with the original Silk's `silk-ui/modules/inspect` (core, server, cli and mcp). It covers the host commands, the protocol, the clients, stale socket recovery and environment startup. The socket transport internals and the lock-free queues are out of scope here.

Status words:

* **Same**: the behaviour matches the original Silk. Where a test or an oracle exists, the bytes match.
* **Partial**: the feature exists, with the differences in the notes.
* **Missing**: Silk does not have it.

## Startup and transport

| Upstream item | Silk | Notes |
|---|---|---|
| `SILK_UI_INSPECT` with `1`, `tcp:PORT` or a socket path | Same | `Server.start` reads the variable and `Server.startAt` takes a spec. Both print `ui-inspect: listening on ...` with an absolute path or the bound port. |
| A bad address prints a message and stays off | Same | Same wording as the original Silk. |
| Stale socket recovery | Same | A failed bind probes the path. A live socket is kept and the bind fails. A file that is not a socket is kept. A dead socket is replaced. Close removes the socket file. Covered by `recovery()` in `tests.silk`. |
| `tcp:0` reports the bound port | Same | `Server.location` holds it. |
| Debug build gate (`devtools.enabled`) | Partial | Original Silk serves only in unoptimized builds. Silk apps opt in by calling `Server.start`. `0` or an unset variable means off. |
| `window_loom.silk` startup | Same | It calls `Server.start(true)`, so `1` or an empty value selects the default socket and the address or the reason the server is off goes to standard error. |

## Protocol commands

All of these are dispatched by the retained host (`loom/retained_inspector.silk`) for protocol 2 (one shot) and protocol 3 (sessions with pending waits).

| Command | Silk | Notes |
|---|---|---|
| hello, subscribe, unsubscribe | Same | |
| tree, events, query | Same | |
| snapshot | Same | It writes the original Silk's `describe` text: kind, `#id`, role, label, testId, quoted text, states, `[x,y wxh]` and scroll. With `styles` it adds background, border, radius, shadow, `display=none` and an inherited color that differs from the parent's. See the remaining items for font size, weight and opacity. |
| inspect | Same | The style section lists the client's blocks per state (base, hover, active, focus, focus-visible, starting), the inspector's edits as `style <state> edited` and the stylesheet rules that match the node, highest priority first with their sheet and specificity. A declaration that a later edit or a stronger rule hides is marked `/* overridden */`. After a `setStyle` with `replace`, every client declaration in that state is marked overridden and the edit block is titled `edited, replacing`, as in the original Silk. The client's block then counts for nothing in computed styles, rule overrides and `styles`. Computed styles cascade the node's and its ancestors' active blocks. Without host declarations they come from the used layout style and paint. |
| pick, highlight, pickMode | Same | |
| screenshot | Same | `node` crops and `"highlight":false` skip the overlay. `maxWidth` uses the original Silk's box average and rounds the height down. |
| click, hover, scroll, pointer, press, key, type | Same | |
| wait | Same | Pending replies `{"ok":false,"pending":true}` in sessions. |
| stats | Partial | The members and their order match the original Silk's `FrameStats`. The layout members come from the tree's own `work` counters and `lastLayout` (fullLayouts is the nodes laid out, sizeProbes the measured nodes, cacheHits the reused boxes and reusedLayouts the patched ones). The style members and `style.fullCauses` (the original Silk's 24 cause names) are filled when the host reports each restyle. A host with a `silkui.styled` engine does that with `Protocol.styled`, which `loom/retained_styled.silk` calls every frame. The engine names a full pass with ui-tree's causes: set-root for the first pass, adopt-sheet for a new stylesheet, media-cond for a new viewport and other when a pass grew its storage. The original Silk counts more causes (anchors, fonts, zoom) that the Silk engine does not have. Loom program hosts have no style engine, so their counters stay 0. Silk adds `layouts` and a `work` map of the nonzero counters. |
| frames | Same | Hosts time layout and paint per frame: `retained_styled.silk`, the headless script host, `window_loom.silk` and `loom-notes`. Retained records carry the tree's node count and layout passes. |
| GPU live frame copies (`"source":"gpu"`) | Same | A host that sets `liveFrames` makes screenshots wait for its next copy, passes the read-back rows to `Inspector.afterLiveFrame` and the reply carries `"source":"gpu"`. `loom/native_host` does this in a native window: it asks `silkui/native_host` to copy the next presented frame to a mappable buffer and read it back. `loom/native_host/check.py` checks the reply, the pixels against a CPU screenshot of the same scene and `gpuMs`, under Xvfb and lavapipe. The PNG is encoded on the UI thread, not on a worker as in the original Silk. |
| performance | Same | `startup` is set when the first frame is drawn. `windowMs` and `gpuMs` are the times the host reports with `windowOpened` and `gpuReady`, and stay 0 otherwise. `window_loom.silk` and `loom-notes` report the window. `loom/native_host` reports the window and the time its WebGPU device was ready. Interactions time the first named input (press, click, wheel, type, paste, key) to the frame that shows it, and a slow one prints the original Silk's line to standard error. |
| styles | Same | It adds a `rules` array (selector, sheet, specificity, declarations with `important` and `overridden`) when the host registered sheets with `Protocol.addSheet` or a `silkui.styled` engine reports its stylesheet, which is named `stylesheet`. |
| setStyle, resetStyles, edits, comment, resolve | Same | |
| audit | Same | Rules: unnamed, no-role, not-focusable, small-target, contrast (`loom/audit.silk`). |
| viewEvents, break | Same | |
| `<id>.<cmd>` extension commands | Same | `loom/retained_extensions.silk`. |

Topics: tree, frame, events, roots, highlight, pick, edits and extension topics. All are present.

## CLI (`ui-inspect-cli`)

`tools/inspect/compare_original.py` runs 77 CLI cases against the original Silk binary and the Silk binary with a scripted fake app. All 77 match on stdout, stderr and exit code.

| Item | Silk | Notes |
|---|---|---|
| Commands and positional grammar | Same | Error texts match the original Silk, for example `pick takes X Y` and `unknown option X`. |
| Text options: phase key role name label text test-id code state status kind property author | Same | |
| Number options: interval columns tile-width button node within dx dy count limit x y since seq reply | Same | A bad `--timeout` falls back to 5000, like the original Silk. |
| Flags: exact hidden gone styles replace reopen json, `--timeout`, `--modifiers`, `--connect` | Same | |
| `raw` sends the request verbatim | Same | |
| Pretty output for extensions, frames, performance, edits and audit | Same | |
| `wait` retries every 50 ms and prints `timed out` | Same | |
| `capture` contact sheet | Same | Pixels match except the timing captions, which differ from run to run. |
| Unreachable app message and usage line | Same | |

## MCP server (`ui-inspect-mcp`)

`compare_original.py` also runs four MCP sessions against each binary, over a socket path and over TCP. All eight match, so the script reports 85 of 85. The sessions cover the protocol and the tools, an extension call before tools/list, the styles, stats, frames and performance tools, and a last line without a newline.

| Item | Silk | Notes |
|---|---|---|
| initialize, ping, tools/list, tools/call | Same | tools/list asks the app's hello first, like the original Silk. |
| 28 tools: ui_status, ui_snapshot, ui_query, ui_inspect, ui_pick, ui_highlight, ui_screenshot, ui_click, ui_hover, ui_scroll, ui_pointer, ui_press, ui_key, ui_type, ui_wait, ui_stats, ui_frames, ui_performance, ui_events, ui_styles, ui_set_style, ui_reset_styles, ui_edits, ui_comment, ui_resolve, ui_pick_mode, ui_audit, ui_capture | Same | The catalog is generated from the original Silk binary's bytes (`generate_catalog.py`). |
| Learn the app before the first call | Same | |
| `ui_capture` sampling and pacing | Same | |
| `ui_wait` retries with a 5000 ms default | Same | |
| Error and message texts | Same | |
| A last input line without a newline | Same | Both drop it. |

## Hosts

| Host | Reports |
|---|---|
| `loom/retained_styled.silk` (a retained tree styled by `silkui.styled`) | Style counters and causes, the stylesheet, tags, ids, classes, inline styles and computed paint for `inspect`, `styles`, `snapshot --styles` and `audit`, frame times, startup and interactions. `loom-host-tests` serves such an app with `INSPECT_TEST_APP=styled`, and `test_clients.py --live` checks all of these over the socket. |
| `loom/retained_headless.silk` | Frame times and interactions. The client does its own styling, so it reports restyles itself. |
| `loom/window_loom.silk`, `loom-notes` (Loom program inspector) | `frames` and `performance` with the window open time, frame times and interactions. `stats` has geometry, layouts and renders only. |
| `loom/native_host` (a `silkui.styled` tree in a `silkui/native_host` window) | The same as `retained_styled.silk`, plus GPU live frames for `screenshot` and `windowMs` and `gpuMs` for `performance`. The `loom-native-inspect` example serves it. |
| `silkui/window_host.silk` | No inspector. It sits below `loom`, which holds the inspector. |

## Headless scripts (`loom/retained_headless.silk`)

| Item | Silk | Notes |
|---|---|---|
| Command lines from `ui_inspect_server/commands.silk` | Same | |
| `wait Ns` / `wait Nms`, `size` | Same | |
| `record FILE` / `stop`, `--show-input`, `--overview` | Same | ffmpeg from `SILK_UI_FFMPEG` or the usual paths. `.mp4` and `.mov` get padding and yuv420p. A FILE ending in `/` keeps PNG frames. A script that ends while recording still encodes. |
| `drop`, `shortcut`, `tray`, `tray-item`, `click-notification` | Same | Through the `Client.desktop` interface method. A host without a tray refuses tray lines. |
| Replies printed like the original Silk | Same | |
| Wait patience | Same | A command gets 600 frames (10 s of virtual time) whatever its own timeout, with the original Silk's messages `no reply within 10 seconds` and `the wait did not hold within 10 seconds`. |

## Performance

A request over the Unix socket to the live inbox host in `loom-host-tests` (42 nodes, direct backend, `-O3`) takes about 1.2 ms per round trip for hello, tree, snapshot, query and inspect alike. The host's poll loop bounds that figure, not the tree work. A comparison with the original Silk on a large tree was not made: it needs an original Silk app with the same large tree served over its inspector.

## Remaining items

These need host features that other work owns. The inspector side is in place for each.

* **Style engine details.** `Styled` reports its passes, stylesheet and node identities, but not the cache hit counts (`cacheHits` stays 0) or root restyles. Rules are matched again by the inspector from the stylesheet text, not taken from the engine's cascade. The computed style of a node without host declarations comes from the used layout style and paint.
* **Real applications.** No shipped application uses `silkui.styled` yet. The styled host runs in `loom-host-tests`. Loom applications style nodes in code, so they have no style counters.
* **Paint properties.** `silkui.paint.Paint` has no font size, font weight or opacity, so `snapshot` with styles omits `font-size=`, `font-weight=` and `opacity=`. The describe golden drops those two words from the upstream line for that reason.
* **Input details.** The tree does not keep a text selection or placeholder, so `describe` omits them.
* **GPU window hosts.** Only `loom/native_host` reads frames back from the GPU. It presents CPU pixels with `writeTexture`, so the copy shows the same pixels the CPU painted, not a GPU renderer's output as in the original Silk. Hosts built on `silkui.window_host` (several roots) and the Loom program hosts (`window_loom.silk`) do not serve live frames yet, and their `gpuMs` stays 0. PNG encoding runs on the UI thread, not on a worker as in the original Silk.
* **Replace edits in layout.** A `replace` edit hides the client's block in the inspector's text and computed styles. The tree still lays out the client's style under the edit, because `Design` applies edits on top of the node's style.
* **Loom program inspector.** In `loom/inspector.silk`, `inspect` returns the node and its box, not the original Silk's text view with style sections, and there is no `styles` command.

# Inspector parity with Silk

This table compares the Vel inspector with Silk's `silk-ui/modules/inspect` (core, server, cli and mcp). It covers the host commands, the protocol, the clients, stale socket recovery and environment startup. The socket transport internals and the lock-free queues are out of scope here.

Status words:

* **Same**: the behaviour matches Silk. Where a test or an oracle exists, the bytes match.
* **Partial**: the feature exists, with the differences in the notes.
* **Missing**: Vel does not have it.

## Startup and transport

| Upstream item | Vel | Notes |
|---|---|---|
| `SILK_UI_INSPECT` with `1`, `tcp:PORT` or a socket path | Same | `Server.start` reads the variable and `Server.startAt` takes a spec. Both print `ui-inspect: listening on ...` with an absolute path or the bound port. |
| A bad address prints a message and stays off | Same | Same wording as Silk. |
| Stale socket recovery | Same | A failed bind probes the path. A live socket is kept and the bind fails. A file that is not a socket is kept. A dead socket is replaced. Close removes the socket file. Covered by `recovery()` in `tests.vel`. |
| `tcp:0` reports the bound port | Same | `Server.location` holds it. |
| Debug build gate (`devtools.enabled`) | Partial | Silk serves only in unoptimized builds. Vel apps opt in by calling `Server.start`. `0` or an unset variable means off. |
| `window_loom.vel` startup | Same | It calls `Server.start(true)`, so `1` or an empty value selects the default socket and the address or the reason the server is off goes to standard error. |

## Protocol commands

All of these are dispatched by the retained host (`loom/retained_inspector.vel`) for protocol 2 (one shot) and protocol 3 (sessions with pending waits).

| Command | Vel | Notes |
|---|---|---|
| hello, subscribe, unsubscribe | Same | |
| tree, events, query | Same | |
| snapshot | Same | It writes Silk's `describe` text: kind, `#id`, role, label, testId, quoted text, states, `[x,y wxh]` and scroll. With `styles` it adds background, border, radius, shadow, `display=none` and an inherited color that differs from the parent's. See the remaining items for font size, weight and opacity. |
| inspect | Same | The style section lists the client's blocks per state (base, hover, active, focus, focus-visible, starting), the inspector's edits as `style <state> edited` and the stylesheet rules that match the node, highest priority first with their sheet and specificity. A declaration that a later edit or a stronger rule hides is marked `/* overridden */`. Computed styles cascade the node's and its ancestors' active blocks. Without host declarations they come from the used layout style and paint. |
| pick, highlight, pickMode | Same | |
| screenshot | Same | `node` crops and `"highlight":false` skip the overlay. `maxWidth` uses Silk's box average and rounds the height down. |
| click, hover, scroll, pointer, press, key, type | Same | |
| wait | Same | Pending replies `{"ok":false,"pending":true}` in sessions. |
| stats | Partial | The members and their order match Silk's `FrameStats`. The layout members come from the tree's own `work` counters and `lastLayout` (fullLayouts is the nodes laid out, sizeProbes the measured nodes, cacheHits the reused boxes and reusedLayouts the patched ones). The style members and `style.fullCauses` (Silk's 24 cause names) are filled when the host reports each restyle with `Protocol.restyled`. No Vel host does that yet, see the remaining items. Vel adds `layouts` and a `work` map of the nonzero counters. |
| frames | Same | |
| GPU live frame copies (`"source":"gpu"`) | Partial | The inspector side is done: a host that sets `liveFrames` makes screenshots wait for its next copy, passes the read-back rows to `Inspector.afterLiveFrame` and the reply carries `"source":"gpu"`. No Vel window host renders through the GPU yet, so nothing calls it outside the tests. |
| performance | Same | `startup` is set when the first frame is drawn. `windowMs` and `gpuMs` are the times the host reports with `Protocol.windowOpened` and `Protocol.gpuReady`, and stay 0 otherwise. |
| styles | Same | It adds a `rules` array (selector, sheet, specificity, declarations with `important` and `overridden`) when the host registered sheets with `Protocol.addSheet`. |
| setStyle, resetStyles, edits, comment, resolve | Same | |
| audit | Same | Rules: unnamed, no-role, not-focusable, small-target, contrast (`loom/audit.vel`). |
| viewEvents, break | Same | |
| `<id>.<cmd>` extension commands | Same | `loom/retained_extensions.vel`. |

Topics: tree, frame, events, roots, highlight, pick, edits and extension topics. All are present.

## CLI (`ui-inspect-cli`)

`tools/inspect/compare_silk.py` runs 77 CLI cases against the Silk binary and the Vel binary with a scripted fake app. All 77 match on stdout, stderr and exit code.

| Item | Vel | Notes |
|---|---|---|
| Commands and positional grammar | Same | Error texts match Silk, for example `pick takes X Y` and `unknown option X`. |
| Text options: phase key role name label text test-id code state status kind property author | Same | |
| Number options: interval columns tile-width button node within dx dy count limit x y since seq reply | Same | A bad `--timeout` falls back to 5000, like Silk. |
| Flags: exact hidden gone styles replace reopen json, `--timeout`, `--modifiers`, `--connect` | Same | |
| `raw` sends the request verbatim | Same | |
| Pretty output for extensions, frames, performance, edits and audit | Same | |
| `wait` retries every 50 ms and prints `timed out` | Same | |
| `capture` contact sheet | Same | Pixels match except the timing captions, which differ from run to run. |
| Unreachable app message and usage line | Same | |

## MCP server (`ui-inspect-mcp`)

`compare_silk.py` also runs four MCP sessions against each binary, over a socket path and over TCP. All eight match, so the script reports 85 of 85. The sessions cover the protocol and the tools, an extension call before tools/list, the styles, stats, frames and performance tools, and a last line without a newline.

| Item | Vel | Notes |
|---|---|---|
| initialize, ping, tools/list, tools/call | Same | tools/list asks the app's hello first, like Silk. |
| 28 tools: ui_status, ui_snapshot, ui_query, ui_inspect, ui_pick, ui_highlight, ui_screenshot, ui_click, ui_hover, ui_scroll, ui_pointer, ui_press, ui_key, ui_type, ui_wait, ui_stats, ui_frames, ui_performance, ui_events, ui_styles, ui_set_style, ui_reset_styles, ui_edits, ui_comment, ui_resolve, ui_pick_mode, ui_audit, ui_capture | Same | The catalog is generated from the Silk binary's bytes (`generate_catalog.py`). |
| Learn the app before the first call | Same | |
| `ui_capture` sampling and pacing | Same | |
| `ui_wait` retries with a 5000 ms default | Same | |
| Error and message texts | Same | |
| A last input line without a newline | Same | Both drop it. |

## Headless scripts (`loom/retained_headless.vel`)

| Item | Vel | Notes |
|---|---|---|
| Command lines from `ui_inspect_server/commands.vel` | Same | |
| `wait Ns` / `wait Nms`, `size` | Same | |
| `record FILE` / `stop`, `--show-input`, `--overview` | Same | ffmpeg from `SILK_UI_FFMPEG` or the usual paths. `.mp4` and `.mov` get padding and yuv420p. A FILE ending in `/` keeps PNG frames. A script that ends while recording still encodes. |
| `drop`, `shortcut`, `tray`, `tray-item`, `click-notification` | Same | Through the `Client.desktop` interface method. A host without a tray refuses tray lines. |
| Replies printed like Silk | Same | |
| Wait patience | Same | A command gets 600 frames (10 s of virtual time) whatever its own timeout, with Silk's messages `no reply within 10 seconds` and `the wait did not hold within 10 seconds`. |

## Performance

A request over the Unix socket to the live inbox host in `loom-host-tests` (42 nodes, direct backend, `-O3`) takes about 1.2 ms per round trip for hello, tree, snapshot, query and inspect alike. The host's poll loop bounds that figure, not the tree work. A comparison with Silk on a large tree was not made: it needs a Silk app with the same large tree served over its inspector.

## Remaining items

These need host features that other work owns. The inspector side is in place for each.

* **Style engine reports.** `silkui.styled.Styled` keeps a `restyle.Status` but not why a full pass ran, and it does not expose authored declarations, cascades or matched rules. So `stats` style counters and `style.fullCauses` stay 0 unless the host calls `Protocol.restyled` with a cause, and `inspect` shows rules only for sheets the host registered with `Protocol.addSheet` and declarations from its `Details` callback. When `Styled` reports causes and its sheets, the host can forward them with no protocol change.
* **Paint properties.** `silkui.paint.Paint` has no font size, font weight or opacity, so `snapshot` with styles omits `font-size=`, `font-weight=` and `opacity=`. The describe golden drops those two words from the upstream line for that reason.
* **Input details.** The tree does not keep a text selection or placeholder, so `describe` omits them.
* **GPU window host.** No Vel silkui or Loom window host renders through the GPU, and the Dawn build that `gpu/prepare.sh` downloads is not prepared here. PNG encoding runs on the UI thread, not on a worker as in Silk.
* **Replace edits.** A `setStyle` with `replace` does not hide the client's block in the `inspect` text, as Silk's does.
* **Loom program inspector.** `loom/inspector.vel`, used by `window_loom.vel`, has no `frames` or `performance` commands. Use the retained inspector for those.

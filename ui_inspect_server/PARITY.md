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
| `window_loom.vel` startup | Partial | It still parses the variable itself, and an empty value means off. |

## Protocol commands

All of these are dispatched by the retained host (`loom/retained_inspector.vel`) for protocol 2 (one shot) and protocol 3 (sessions with pending waits).

| Command | Vel | Notes |
|---|---|---|
| hello, subscribe, unsubscribe | Same | |
| tree, events, snapshot, query, inspect | Same | |
| pick, highlight, pickMode | Same | |
| screenshot | Same | `node` crops and `"highlight":false` skip the overlay. `maxWidth` uses Silk's box average and rounds the height down. |
| click, hover, scroll, pointer, press, key, type | Same | |
| wait | Same | Pending replies `{"ok":false,"pending":true}` in sessions. |
| stats | Partial | The members and their order match Silk's `FrameStats`. The engine counters are 0 unless the host fills `Protocol.counters`. `style.fullCauses` is always empty. Vel adds `layouts` and `work`. |
| frames | Partial | Frames come from the CPU capture. Silk's GPU live frame copies (`"source":"gpu"`) are missing. |
| performance | Partial | `startup` appears only when the host supplies it. |
| styles, setStyle, resetStyles, edits, comment, resolve | Same | |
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

`compare_silk.py` also runs two MCP sessions against each binary, over a socket path and over TCP. All four match.

| Item | Vel | Notes |
|---|---|---|
| initialize, ping, tools/list, tools/call | Same | tools/list asks the app's hello first, like Silk. |
| 28 tools: ui_status, ui_snapshot, ui_query, ui_inspect, ui_pick, ui_highlight, ui_screenshot, ui_click, ui_hover, ui_scroll, ui_pointer, ui_press, ui_key, ui_type, ui_wait, ui_stats, ui_frames, ui_performance, ui_events, ui_styles, ui_set_style, ui_reset_styles, ui_edits, ui_comment, ui_resolve, ui_pick_mode, ui_audit, ui_capture | Same | The catalog is generated from the Silk binary's bytes (`generate_catalog.py`). |
| Learn the app before the first call | Same | |
| `ui_capture` sampling and pacing | Same | |
| `ui_wait` retries with a 5000 ms default | Same | |
| Error and message texts | Same | |
| A last input line without a newline | Partial | Vel answers it. Silk drops it. |

## Headless scripts (`loom/retained_headless.vel`)

| Item | Vel | Notes |
|---|---|---|
| Command lines from `ui_inspect_server/commands.vel` | Same | |
| `wait Ns` / `wait Nms`, `size` | Same | |
| `record FILE` / `stop`, `--show-input`, `--overview` | Same | ffmpeg from `SILK_UI_FFMPEG` or the usual paths. `.mp4` and `.mov` get padding and yuv420p. A FILE ending in `/` keeps PNG frames. A script that ends while recording still encodes. |
| `drop`, `shortcut`, `tray`, `tray-item`, `click-notification` | Same | Through the `Client.desktop` interface method. A host without a tray refuses tray lines. |
| Replies printed like Silk | Same | |
| Wait patience | Partial | Vel uses the command timeout instead of a fixed 10 s and keeps the `command timed out` message. |

## Performance

A request over the Unix socket to the live inbox host in `loom-host-tests` (42 nodes, direct backend, `-O3`) takes about 1.2 ms per round trip for hello, tree, snapshot, query and inspect alike. The host's poll loop bounds that figure, not the tree work. A comparison with Silk on a large tree was not made: it needs a Silk app with the same large tree served over its inspector.

## Other open items

* Scene composition and full style inspection, as listed in the [ui_inspect README](../ui_inspect/README.md).
* Silk specific `describe` output for Silk trees in `ui_tree`.

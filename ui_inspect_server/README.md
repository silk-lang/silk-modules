# UI inspector channels

[Local JSON-lines transport](mod.silk) adapted from the original Silk's inspector server. [Tests](tests.silk) cover split UTF-8 input, CRLF framing, multi-request delivery, fair local queues, TCP loopback and Unix sockets. Run `silk run --target tests --backend=direct` and `silk run --target tests --backend=llvm` here.

* `Server.make(a)` starts with networking off. `openLocal()` returns a stable in-memory peer ID for `sendLocal` and `receiveLocal`.
* `Address.parse(spec)` takes `1` for `silk-ui-inspect.sock`, a Unix socket path or `tcp:PORT` for IPv4 loopback. Call `server.listen(address)` explicitly. Port zero selects an ephemeral port available through `server.port()`. A socket file that no process answers on is stale and gets replaced. A live socket or a file of another type causes a bind failure. Closing the server removes its socket file.
* `server.start(announce)` reads `SILK_UI_INSPECT` and listens there, as the original Silk's `Inspector.start` does. A relative socket path is resolved against the working directory, and `server.location` holds the bound address as `unix:PATH` or `tcp:127.0.0.1:PORT`. An unset variable or `0` leaves the server off. With `announce`, the address or the reason for staying off goes to standard error. `startAt(spec, announce)` takes the value directly.
* `Channel.connect(a, address, timeoutMs)` opens the client side. Call `send(line)` without a newline. Poll `flush()` for queued writes and `receive(&mut buffer)` for a complete line.
* `server.poll(&mut line)` accepts at most one connection, services pending writes and selects one complete request in round-robin order. Use the returned index with `at` before the next poll. Process the request with the peer's session, queue a reply with `channel.send`, and mark one-shot peers closing. Keep polling while responses are pending.

The transport supports up to 32 simultaneous peers, 4 MiB per line and 8 MiB per direction per peer. Storage grows on demand. A partial input line keeps its scan cursor. Socket operations are nonblocking, with bounded work per poll. Callers can poll at the server’s recommended interval or register a parker with `Channel.setUnparker` to wake a reader when an in-process peer sends a command.

The inspector can read application data and generate user input. Enable it only in a trusted local development session. The transport provides no authentication. See [Loom's integration](../loom/inspector.silk) for the application protocol.

## Clients

[PARITY.md](PARITY.md) lists each upstream command, option and tool and how the Silk inspector compares.

Run the following commands from the **repository root**. Use an app that has opted into the inspector. Both clients read `SILK_UI_INSPECT` and accept `--connect` as an override.

```sh
silk run --target ui-inspect-cli -- --connect app.sock snapshot
silk run --target ui-inspect-cli -- --connect app.sock query --role button --exact
silk run --target ui-inspect-cli -- --connect app.sock capture frames.png --count 4 --interval 100
silk build --target ui-inspect-mcp -O3
.silk-cache/out/ui-inspect-mcp --connect app.sock
```

[The CLI](../tools/inspect/cli.silk) follows the original Silk's `cli.silk` and `commands.silk`. It takes the same commands and options, and gives the same messages and exit codes: 0 when the command succeeds, 1 when it fails and 2 when the app cannot be reached or the arguments are wrong. `extensions`, `frames`, `performance`, `edits` and `audit` print text for people, and `--json` prints the reply line instead. `snapshot` and `inspect` print their text, `screenshot` writes its PNG, and other commands print the reply line as the app sent it. A pending `wait` is asked again every 50 ms until `--timeout`. `capture` passes its target options to every screenshot and prints the sample times. The original Silk's CLI has no per-command help either. The original Silk's `modules/inspect/cli/README.md` lists the commands.

[The MCP server](../tools/inspect/mcp.silk) speaks newline-delimited JSON-RPC on standard input and output. [The bridge](../tools/inspect/bridge.silk) is a port of the original Silk's `mcp.silk`. It advertises 28 built-ins even offline and learns extension commands and schemas from the connected app. Calls run one at a time. A pending `ui_wait` is asked again every 50 ms until its timeout, and a [capture](../tools/inspect/capture.silk) asks for each sample at its due time, so a long capture delays later calls. As in the original Silk's driver, a last input line without a newline is dropped. The schema [generator](../tools/inspect/generate_catalog.py) takes the original Silk `ui-inspect-mcp` executable as its only argument and keeps its bytes. Regeneration is unnecessary for normal builds. A listed tool still requires support from the app.

Run `silk build --target ui-inspect-cli`, `silk build --target ui-inspect-mcp` and `python3 tools/inspect/test_clients.py` at the root for process-level checks using temporary Unix sockets and TCP loopback. They verify wire commands, timeouts, JSON-RPC errors, extension calls, snapshots and PNG sample placement after a resize.

`python3 tools/inspect/compare_original.py ORIGINAL_BIN_DIR` runs both clients and the originals against one scripted app and reports every difference in exit code, output, written files and request lines. Build the originals with `$ORIGINAL_SILK build --manifest-path modules/inspect/cli/silk.toml` and `$ORIGINAL_SILK build --manifest-path modules/inspect/mcp/silk.toml` in the silk-ui checkout. Capture timings and image data are masked because they depend on the clock.

## Retained tree integration

[The retained inspector](../loom/retained_server.silk) serves a SilkUI tree directly. It shares the query and design implementations with Loom. Create an `Inspector` with the device-pixel width and height, open a local channel or listen on a socket, then call `poll` at each turn. For a host with multiple roots, call `pollRoots` to apply style overrides through the root manager and exclude windows marked aside. A protocol 3 hello negotiates sessions and supported topics.

Drain `dispatchNext` between host reactions or use `state.beginNext` and `state.finishNext` when the host can cancel defaults. Call `state.observe` before clearing each batch of event records. Framing resumes when `afterFrame` or `afterFrameScene` confirms settlement. The latter accepts composed RGBA pixels and a pending flag. The first screenshot requests a fresh frame, and the server retains subsequent scenes for 120 frames after the most recent request. PNG encoding is synchronous. Hosts can supply declaration details, paint samples, style counters and timing data through [Protocol](../loom/retained_inspector.silk):

* `addSheet(name, source)` registers a stylesheet whose matching rules `inspect` and `styles` list.
* `styled(tree, engine)` takes a `silkui.styled.Styled` engine after each restyle: its pass, its cause for a full pass, its stylesheet, node identities, inline styles and computed paint. [retained_styled.silk](../loom/retained_styled.silk) runs a whole frame this way: restyle, report, inspector edits, layout, draw and timing.
* `restyled(status, full, cause)` reports a restyle from any other engine, with one of the `CAUSE_*` numbers for a full pass. It fills the style members of `stats` and `style.fullCauses`. Layout members come from the tree.
* `input(tree, input, handleMs)` times a dispatched input to the frame that shows it, for `performance`. `timeline.timed(layoutMs, paintMs)` gives the next frame's times.
* `windowOpened()` and `gpuReady()` mark startup steps for `performance`. The first drawn frame completes `startup`.
* A host that reads frames back from the GPU sets `state.liveFrames`. While `wantsCopy()` is true, it passes the next copy to `afterLiveFrame(tree, rows, stride, width, height, bgra, pending)`. The screenshot reply then carries `"source":"gpu"`.

For a live fixture, also build `silk build --target loom-host-tests` and run `python3 tools/inspect/test_clients.py .silk-cache/out --live` from the repository root. This check starts a local inbox tree and verifies MCP requests, click event delivery, node screenshots, waits and errors through the actual Unix socket. It then starts an app styled by `silkui.styled` and checks its style counters, full pass causes, matched rules, styled snapshot, frame times, startup and interactions.

GPU live frames have their own check, because they need a window, Dawn and Vulkan: `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json python3 loom/native_host/check.py` runs a styled app in a native window under Xvfb and checks that `screenshot` answers with `"source":"gpu"`, that the pixels match a CPU screenshot of the same scene, and that `performance` reports `gpuMs`. It skips when Dawn, the window bridge library, xvfb-run or a Vulkan driver is missing. See [loom/native_host](../loom/native_host/README.md).

## Application extensions

Register each extension's JSON description through `inspector.state.extensions.extend`. The [registry](../loom/retained_extensions.silk) advertises namespaced commands and topics in the hello response. It suspends reading a requesting peer while its handler is pending. Other peers continue independently. Call `inspector.serveExtension(id, &mut handler)` each turn to process requests, publish changed topics and deliver remote view batches. Frame boundaries release coalesced topic updates.

[The notes example](../loom/retained_extension_tests.silk) includes a data panel and an interactive view. Its MCP integration test calls an extension tool before discovery. [The remote codec](remote.silk) borrows strings from the parsed document. Reuse the ID vector and stylesheet buffer after consuming each mutation, and the path vector after consuming each event.

## Headless scripts

[Headless](../loom/retained_headless.silk) runs inspector commands over a local session. Implement its `Client` callbacks for external work, event handling, drawing and desktop events. Call `runFile` with a script path or `run` with its contents. A failed line stops the script with status 1 and leaves the line number and diagnostic in `line` and `problem`. As in the original Silk, a command gets 10 s of virtual time whatever its own timeout. The simulation clock advances at 60 frames per second and pauses during external work. The same clock drives `bench`.

```text
click --test-id counter
wait --text 1 --timeout 1000
snapshot "after click.txt"
screenshot after.png
size 160 80 1
record frames/ --show-input
press Enter
wait 0.5s
stop
record run.mp4 --overview overview.png
drop notes.txt at 40 30
tray right
shortcut 2
click-notification 1
```

The lines and messages follow the original Silk's `headless.silk`. Replies of commands that report something, and `snapshot` or `inspect` text without a file, go to `output` and, with `echo` (the default), to standard output. A recording to a path ending in `/` keeps numbered PNG frames. Any other path keeps raw RGBA frames in `FILE.frames/` and makes them into a 60 fps video with ffmpeg at `stop` or at the end of the script, then removes the frames. Video files ending in `.mp4` or `.mov` get even sizes and 4:2:0 color. `--overview PNG` writes up to twelve frames picked across the recording as one image. `SILK_UI_FFMPEG` names ffmpeg, otherwise the usual install paths are searched. `drop`, `shortcut`, `tray`, `tray-item` and `click-notification` go to `Client.desktop`, which returns false when the host does not support the event. [Tests](../loom/retained_headless_tests.silk) replay the counter, decode captured frames, verify that the pointer ring and key caption appear, deliver desktop events, check printed replies and, where ffmpeg is installed, make a video and an overview.

# UI inspector channels

[Local JSON-lines transport](mod.vel) adapted from Silk's inspector server. [Tests](tests.vel) cover split UTF-8 input, CRLF framing, multi-request delivery, fair local queues, TCP loopback and Unix sockets. Run `vel run --target tests --backend=direct` and `vel run --target tests --backend=llvm` here.

* `Server.make(a)` starts with networking off. `openLocal()` returns a stable in-memory peer ID for `sendLocal` and `receiveLocal`.
* `Address.parse(spec)` takes `1` for `silk-ui-inspect.sock`, a Unix socket path or `tcp:PORT` for IPv4 loopback. Call `server.listen(address)` explicitly. Port zero selects an ephemeral port available through `server.port()`. An existing socket path causes a bind failure.
* `Channel.connect(a, address, timeoutMs)` opens the client side. Call `send(line)` without a newline. Poll `flush()` for queued writes and `receive(&mut buffer)` for a complete line.
* `server.poll(&mut line)` accepts at most one connection, services pending writes and selects one complete request in round-robin order. Use the returned index with `at` before the next poll. Process the request with the peer's session, queue a reply with `channel.send`, and mark one-shot peers closing. Keep polling while responses are pending.

The transport supports up to 32 simultaneous peers, 4 MiB per line and 8 MiB per direction per peer. Storage grows on demand. A partial input line keeps its scan cursor. Socket operations are nonblocking, with bounded work per poll. Callers can poll at the server’s recommended interval or register a parker with `Channel.setUnparker` to wake a reader when an in-process peer sends a command.

The inspector can read application data and generate user input. Enable it only in a trusted local development session. The transport provides no authentication. See [Loom's integration](../loom/inspector.vel) for the application protocol. Automatic environment startup and stale socket recovery remain open.

## Clients

Run the following commands from the **repository root**. Use an app that has opted into the inspector. Both clients read `SILK_UI_INSPECT` and accept `--connect` as an override.

```sh
vel run --target ui-inspect-cli -- --connect app.sock snapshot
vel run --target ui-inspect-cli -- --connect app.sock query --role button --exact
vel run --target ui-inspect-cli -- --connect app.sock capture frames.png --count 4 --interval 100
vel build --target ui-inspect-mcp -O3
.vel-cache/out/ui-inspect-mcp --connect app.sock
```

[The CLI](../tools/inspect/cli.vel) handles command translation, snapshots, pending replies, file output, screenshots and [timed contact sheets](../tools/inspect/capture.vel). General replies are JSON. Some Silk formatting, detailed errors, capture selectors and per-command help remain open.

[The MCP server](../tools/inspect/mcp.vel) speaks newline-delimited JSON-RPC on standard input and output. It advertises 28 built-ins even offline and learns extension commands and schemas from the connected app. Requests run synchronously. A long capture delays other requests. The schema [generator](../tools/inspect/generate_catalog.py) takes the original Silk `ui-inspect-mcp` executable as its only argument. Regeneration is unnecessary for normal builds. A listed tool still requires support from the app.

Run `vel build --target ui-inspect-cli`, `vel build --target ui-inspect-mcp` and `python3 tools/inspect/test_clients.py` at the root for process-level checks using temporary Unix sockets and TCP loopback. They verify wire commands, timeouts, JSON-RPC errors, extension calls, snapshots and PNG sample placement after a resize.

## Retained tree integration

[The retained inspector](../loom/retained_server.vel) serves a SilkUI tree directly. It shares the query and design implementations with Loom. Create an `Inspector` with the device-pixel width and height, open a local channel or listen on a socket, then call `poll` at each turn. For a host with multiple roots, call `pollRoots` to apply style overrides through the root manager and exclude windows marked aside. A protocol 3 hello negotiates sessions and supported topics.

Drain `dispatchNext` between host reactions or use `state.beginNext` and `state.finishNext` when the host can cancel defaults. Call `state.observe` before clearing each batch of event records. Framing resumes when `afterFrame` or `afterFrameScene` confirms settlement. The latter accepts composed RGBA pixels and a pending flag. The first screenshot requests a fresh frame, and the server retains subsequent scenes for 120 frames after the most recent request. PNG encoding is synchronous. Hosts can supply declaration details, paint samples, style counters and timing data through [Protocol](../loom/retained_inspector.vel).

For a live fixture, also build `vel build --target loom-host-tests` and run `python3 tools/inspect/test_clients.py .vel-cache/out --live` from the repository root. This check starts a local inbox tree and verifies MCP requests, click event delivery, node screenshots, waits and errors through the actual Unix socket.

## Application extensions

Register each extension's JSON description through `inspector.state.extensions.extend`. The [registry](../loom/retained_extensions.vel) advertises namespaced commands and topics in the hello response. It suspends reading a requesting peer while its handler is pending. Other peers continue independently. Call `inspector.serveExtension(id, &mut handler)` each turn to process requests, publish changed topics and deliver remote view batches. Frame boundaries release coalesced topic updates.

[The notes example](../loom/retained_extension_tests.vel) includes a data panel and an interactive view. Its MCP integration test calls an extension tool before discovery. [The remote codec](remote.vel) borrows strings from the parsed document. Reuse the ID vector and stylesheet buffer after consuming each mutation, and the path vector after consuming each event.

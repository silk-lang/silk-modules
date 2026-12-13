# UI inspector channels

[Local JSON-lines transport](mod.vel) adapted from Silk's inspector server. [Tests](tests.vel) cover split UTF-8 input, CRLF framing, multi-request delivery, fair local queues, TCP loopback and Unix sockets. Run `vel run --target tests --backend=direct` and `vel run --target tests --backend=llvm` here.

* `Server.make(a)` starts with networking off. `openLocal()` returns a stable in-memory peer ID for `sendLocal` and `receiveLocal`.
* `Address.parse(spec)` takes `1` for `silk-ui-inspect.sock`, a Unix socket path or `tcp:PORT` for IPv4 loopback. Call `server.listen(address)` explicitly. Port zero selects an ephemeral port available through `server.port()`. An existing socket path causes a bind failure.
* `Channel.connect(a, address, timeoutMs)` opens the client side. Call `send(line)` without a newline. Poll `flush()` for queued writes and `receive(&mut buffer)` for a complete line.
* `server.poll(&mut line)` accepts at most one connection, services pending writes and selects one complete request in round-robin order. Use the returned index with `at` before the next poll. Process the request with the peer's session, queue a reply with `channel.send`, and mark one-shot peers closing. Keep polling while responses are pending.

The transport supports up to 32 simultaneous peers, 4 MiB per line and 8 MiB per direction per peer. Storage grows on demand. A partial input line keeps its scan cursor. Socket operations are nonblocking, with bounded work per poll. This implementation uses caller polling in place of Silk's pump threads and wake hooks.

The inspector can read application data and generate user input. Enable it only in a trusted local development session. The transport provides no authentication. See [Loom's integration](../loom/inspector.vel) for the application protocol. The CLI, MCP bridge, automatic environment startup and stale socket recovery remain open.

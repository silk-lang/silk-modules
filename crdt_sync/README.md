# Causal document sync

This module implements the [the original Silk document delta format](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/doc.silk) and [sync protocol v1](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/sync/src/sync.silk). Use the recent standard library described in the [root README](../README.md).

## Editing

1. Create a `Document.make(alloc, actor)` with a unique nonzero actor per editing session. Actor zero is reserved for read-only servers.
2. Use `insertText`, `deleteText`, `mark`, `unmark`, `insertEmbed`, `set` and `remove`. The first argument is the object's numeric ID. Offsets and lengths count UTF-8 bytes. The document combines adjacent unpublished typing into one insert. If you already have a local operation packet for `nextId()`, use `stage(packet.asStr())`.
3. Borrow the current objects through `text(object)` and `map(object)`. These include pending changes. `commit()` seals the staged operations as one delta whose parents are the previous frontier. `delta(i)` borrows its complete wire bytes.
4. `apply(packet)` commits pending edits and accepts a remote delta once its parents arrive. Repeating the same packet returns `Known`. A conflicting duplicate returns `Invalid`. If an allocation fails while applying edits, reload the document from a saved copy before continuing.

Use `DeltaPacket.fromBytes(alloc, packet)` to retain and inspect a standalone delta. `DeltaPacket.decode(alloc, &mut reader)` consumes one packet from a sequence and leaves the reader unchanged on failure. The packet exposes its ID, parent IDs, operation count and raw operation bodies. `encode` appends its original wire bytes and `copy` makes an independent copy. Use the borrowed view from `Document.delta` for direct forwarding.

## History and persistence

Copy the borrowed tips from `frontier()` before mutating the document. Use `textAt(object, tips)` and `mapAt(object, tips)` for a committed object, or `checkout(tips, freshActor)` for an independent document. Reads use the latest snapshot wholly inside the requested history. They replay the selected tail and retain the original graph and delta IDs.

Automatic snapshots default to every 256 deltas. Adjust the interval with `setSnapshotInterval(n)` or use zero to stop automatic capture. `snapshotNow()` only captures a new committed version. `setSnapshotRetention(n)` discards older snapshots beyond the limit. The default retains all snapshots. Discarding snapshots never prunes causal history or tombstones. Each snapshot retains a persistent B+ tree root and a mark prefix per rich text. It also copies map entries and the frontier. Capture takes constant time per text, independent of the text length, and discarding a snapshot releases its retained roots. Saving encodes the text bytes and tombstones on demand. Use `encodeLatestSnapshot(&mut out)` to append the latest committed version and get its delta count.

[crdt_sync.store](store.silk) implements `MemoryStore.make(alloc)` and shared save and load functions. Use `store.save<MemoryStore, AllocError>(&mut db, documentId, &doc, saved)` with a cursor starting at zero. Retain the returned cursor after a successful save. Use `store.load<MemoryStore, AllocError>(alloc, &mut db, documentId, actor)` to reopen. The [SQLite adapter](../sqlite_store/#document-storage-and-server) uses the same algorithm. Both stores run the [shared lifecycle tests](conformance.silk).

Keep each save cursor tied to its document and store. Saving checks the existing positions after the cursor before appending, so a partially completed save can be retried. A divergent writer at the same position now yields `Conflict` even with a different delta ID. The prefix before the supplied cursor is assumed to match. The memory store keeps each document's bytes in a contiguous buffer indexed by end offsets.

## Replication

Use one `Client.make(documentId)` per local document and server pair. `client.sync(&mut doc, &mut server)` exchanges data with a `MemoryServer.make(alloc)`. Set `server.online = false` to simulate an interruption. Every client must poll to see others' changes.

For a single disconnected client, create `Loopback<MemoryServer>.to(&mut server)`
and set `transport.online = false`. Use
`client.transmit<Loopback<MemoryServer>, TransportError>(&mut doc, &mut transport)`.
The transport returns code 1 when offline and code 2 when the server rejects
a request. Reconnect and retry to send the same pending edits. Release the
borrow before using the server directly. `transmit` also accepts custom
transports that provide `exchange(requestBytes)`.

`MemoryServer.withActor(alloc, actor)` selects the local replica ID for
new and restored documents. Reserve this ID when assigning client IDs.
`MemoryServer.make(alloc)` keeps the read-only default of zero.

Use `server.hosts(id)` or `server.find(id)` to check for a resident document. `server.document(id)` creates an empty one on demand. `server.adopt(id, doc, cursor)` takes ownership of a committed document. It rejects duplicate IDs, pending edits and cursors past the end. `store.persist<MemoryStore, AllocError>(&mut server, &mut db)` writes all dirty documents, returning the number of newly saved deltas. Only use this generic helper when successful writes are durable immediately. The SQLite adapter provides transactional persistence.

For automatic persistence, `store.handle<MemoryStore, AllocError>(alloc, &mut server, &mut db, request)` restores the document on first use and saves it before returning the reply. A new server can reuse the same store. Alternatively, `store.StoredServer<MemoryStore, AllocError>.over(alloc, server, db)` owns both objects. Use `client.exchange<ServerType, ServerError>(&mut doc, &mut server)` with any matching `handle(request)` method. Transport failures preserve their error type.

`doc.missingFor(peerIds)` returns committed sequence numbers in causal order, ignoring IDs unknown to this replica. A peer that has an ID also has its entire ancestry. Fresh clients and clients that name a known single-tip prefix receive a contiguous suffix copied directly from the wire log. At a fork the server walks backward from the two sets of tips. It can stop when all remaining ancestors are shared, then send the missing changes in causal order.

For other transports, send the bytes from `client.request(&mut doc)` and pass the server's reply to `client.receive(&mut doc, bytes)`. Keep one request outstanding. Retry after failure, discarding stale responses. The request names current tips and logarithmically spaced older deltas and includes unacknowledged edits. A reply contains the missing deltas in causal order. A receiver can reorder a batch whose parents follow their children. Incomplete batches fail without advancing the acknowledgement cursor. If an operation in a later delta references an unknown object position, the receiver discards the entire rejected batch and restores prior snapshot boundaries. Edits made while waiting stay unsent.

Use [crdt_sync.tcp](tcp.silk) for local TCP and the [SQLite server](../sqlite_store/#document-storage-and-server) for durability. `tcp.sync(alloc, &mut client, &mut doc, port)` opens one loopback connection per exchange. For the generic client API, construct `tcp.TcpTransport.to(alloc, port)` and pass it to `client.transmit<tcp.TcpTransport, tcp.Error>(&mut doc, &mut transport)`. Call `transport.exchange(requestBytes)` directly for a raw framed exchange.

Bind with `tcp.listenLocal(port)`. Port zero asks the OS for an available port. Read the actual port with `tcp.boundPort(&listener)`. The listener uses the standard library's `TcpListener.bindReusable` so a restarted server can reclaim its loopback port. Call `tcp.serveOne<MemoryServer>(alloc, &listener, &mut server)` once per client. The same function accepts a stored server, including the [SQLite server](../sqlite_store/server.silk). It waits for one connection, answers one request and closes the stream. A malformed request, short frame or rejected server operation returns `Ok(false)`. Accept failures and socket errors are reported separately. Use `tcp.connectLocal(port, start)`, `writeMessage` and `readMessage` for manual exchanges.

Frames use an eight-byte little-endian length and at most 256 MiB of payload, with a 30-second budget per exchange after accept or from the start of the client connection. Receivers read directly into the destination buffer in chunks of at most 64 KiB. Use trusted peers. Wire and causal checks do not prove operation semantics. Only restore snapshots from trusted storage. A matching frontier and clock cannot establish the authenticity of object contents. There is no authentication or encryption.

Run `silk task check crdt_sync both` and `silk task optimized crdt_sync both`. The [tests](tests.silk) exercise wire bytes, history, retries, reversed delivery, truncated responses, concurrent local editing and loopback TCP framing.

The [restart test and server CPU benchmark](../crdt/tasks/README.md) cover
concurrent clients, real TCP connections, SQLite logs, and interchange
with an optional upstream Silk executable.

## Benchmark

Run `silk task bench crdt_sync both` at the repository root. [bench.silk](bench.silk) implements the [the original Silk benchmark](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/bench/src/main.silk) at its default 20,000-byte target, seed 88172645463325252. It types a character at a time, changes the insertion point, backspaces and marks some words. Every workload checks its result against the original Silk checksum.

The table predates the contiguous memory log and the single-tip sync optimization. It reports median milliseconds for 33 rounds on Linux x86-64, logical CPU 2. The [comparison script](../benchmarks/crdt.py) rotates launch order, discards one warmup per program and verifies every checksum. Both Silk builds used the self-hosted compiler `da019c7` with `-O3`. The original Silk version was dev.119 with release optimization. Its original display rounds to whole milliseconds, so the [timing patch](../benchmarks/crdt-clock.patch) reports the existing clock delta in nanoseconds. It changes no workloads. [Results in CSV](../benchmarks/crdt.csv).

| Workload | Checksum | Original Silk | Silk direct | Silk LLVM |
| --- | ---: | ---: | ---: | ---: |
| Type | 20001 | 13.603 | 12.232 | 9.051 |
| Remote replay | 20001 | 9.288 | 9.268 | 7.552 |
| Checkout ×50 | 509667 | 53.685 | 32.383 | 28.375 |
| Historical text ×50 | 509667 | 28.118 | 23.917 | 19.638 |
| Spans ×100 | 66300 | 39.56 | 30.224 | 15.45 |
| Memory save and load | 20001 | 16.624 | 7.026 | 5.335 |

Direct remote replay was effectively tied with the original Silk. The other medians were lower on both Silk backends. These measurements cover a single editor workload. They exclude SQLite, network traffic and concurrent writers.

To repeat, use a temporary copy of the upstream CRDT workspace so the clock change is isolated. From the Silk modules checkout with the original Silk and Silk on the path, run the following commands.

```sh
work=$(mktemp -d)
cp -R ../modules/lib/crdt/modules/{bench,core,btree} "$work/"
printf '[workspace]\nsilk-version = "0.1.0-dev.119+69cd26ea5991"\nmembers = ["bench", "core", "btree"]\n' > "$work/silk.toml"
patch -d "$work" -p1 < benchmarks/crdt-clock.patch
(cd "$work" && $ORIGINAL_SILK run --manifest-path bench/silk.toml --release -- 20000)
silk task bench crdt_sync both
taskset -c 2 python3 benchmarks/crdt.py "$work/build/x86_64-unknown-linux-gnu/release/crdt-bench" --rounds 33
```

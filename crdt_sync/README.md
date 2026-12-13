# Causal document sync

This module implements the [Silk document delta format](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/doc.silk) and [sync protocol v1](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/sync/src/sync.silk). Use the recent standard library described in the [root README](../README.md).

## Editing

1. Create a `Document.make(alloc, actor)` and a [RichText](../crdt_text/) or [Map](../crdt/) for each object you edit. Choose a unique nonzero actor per editing session. Actor zero is reserved for read-only servers.
2. Get the operation ID from `doc.nextId()`. Generate a local edit on the object and pass its packet to `doc.stage(packet.asStr())`. A successful stage consumes the ID, including for a deletion. Coalesce unpublished typing with `extend` before staging. Stage both packets from an embed with consecutive IDs.
3. `commit()` seals the staged operations as one delta whose parents are the previous frontier. `delta(i)` borrows its complete wire bytes. `apply(packet)` commits pending edits and accepts a remote delta once its parents arrive. Repeating the same packet returns `Known`. A conflicting duplicate returns `Invalid`.
4. After receiving edits, reconstruct a committed object with `doc.textAt(object, doc.frontier())` or `doc.mapAt(object, doc.frontier())`. Pass saved tips for an older version. Copy the borrowed tips before mutating the document. `checkout(tips, freshActor)` creates an independent document containing only the selected history.

The document stores a causal log. Your live editing objects remain separate. Object reads rebuild from committed operations and omit pending edits. A checkout or object read scans history. The upstream automatic snapshots, persistent fragment tree, memory store service and conformance suite remain unported.

## Replication

Use one `Client.make(documentId)` per local document and server pair. `client.sync(&mut doc, &mut server)` exchanges data with a `MemoryServer.make(alloc)`. Set `server.online = false` to simulate an interruption. Every client must poll to see others' changes.

For other transports, send the bytes from `client.request(&mut doc)` and pass the server's reply to `client.receive(&mut doc, bytes)`. Keep one request outstanding. Retry after failure, discarding stale responses. The request names current tips and logarithmically spaced older deltas and includes unacknowledged edits. A reply contains the missing deltas in causal order. A receiver can reorder a batch whose parents follow their children. Incomplete batches fail without advancing the acknowledgement cursor. Edits made while waiting stay unsent.

Use [crdt_sync.tcp](tcp.vel) for local TCP and the [SQLite server](../sqlite_store/#document-storage-and-server) for durability. `tcp.sync(alloc, &mut client, &mut doc, port)` opens one loopback connection per exchange. Frames use an eight-byte little-endian length and at most 256 MiB of payload, with a 30-second budget per exchange. Use trusted peers. Wire and causal checks do not prove operation semantics. Invalid object references may surface during replay. There is no authentication or encryption.

Run `vel task check crdt_sync both` and `vel task optimized crdt_sync both`. The [tests](tests.vel) exercise wire bytes, history, retries, reversed delivery, truncated responses, concurrent local editing and loopback TCP framing.

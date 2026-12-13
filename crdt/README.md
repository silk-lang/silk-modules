# Causal graph and add-wins map

Adapted from [Silk CRDT core](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src), including `clock.silk`, `graph.silk`, `codec.silk`, `map.silk` and the Set operation in `doc.silk`.

- `DeltaId` orders a delta by Lamport time and then actor. Use a unique actor per session. `Frontier` keeps sorted, distinct tips and reports clock overflow.
- `CausalGraph.add` accepts parents before children, returning the same local index on replay and no index for unknown parents. `diff` returns the missing IDs in causal order. Both `diff` and `reaches` take a scratch byte per entry. Unknown tips or short buffers return `.None`.
- `Map.make(alloc, object)` creates a replica. Its keys and values are byte strings, including embedded zeros. Use `set` and `remove` with a fresh ID whose timestamp exceeds the observed writes. Each successful local mutation returns an owned packet to pass to another replica's `apply`. Use `has`, `length` and `keyAt` to enumerate live keys. Views from `get` and `keyAt` are borrowed until the next mutation. `encode` and `readSnapshot` preserve the entries of a causally complete prefix.
- Concurrent writes survive a removal that did not observe them. The largest live ID wins a read. The map retains retirements for late packets and rejects truncated input, ID collisions, wrong object IDs and trailing bytes. It retains history in memory, with linear key lookups.
- The packet is a single Silk `Op.Set` body including tag 4 and object ID. Stage packets in [crdt_sync.Document](../crdt_sync/) for causal replication. The [SQLite store](../sqlite_store) can persist opaque bytes.

See [tests.vel](tests.vel) for two concurrent writers, out-of-order delivery, duplicate handling, malformed packets and a graph with a fork and merge. [Collaborative text](../crdt_text) builds on these IDs and codecs. See [rich text](../crdt_text/rich.vel), [document sync](../crdt_sync/) and [SQLite persistence](../sqlite_store/). See [the persistent B+ tree](../crdt_btree/) for the text index.

# Collaborative plain text

A Vel port of [Silk CRDT text](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/text.silk). It shares `DeltaId` and the unsigned LEB128 codec with [crdt](../crdt). Each replica owns an append-only byte buffer, insertion records and a vector of fragments in document order.

## Replication

Each editing session needs a unique actor ID. Issue a new Lamport timestamp above all observed timestamps for each insert. Use the same object ID on every replica. Pass the resulting packet to each peer in causal order.

```vel
import crdt_text { Text, DeltaId, Apply }
import std.mem.allocator { AllocRef }
import std.mem.layout { AllocError }
import std.mem.system { SystemAllocator }

fn edit(a: AllocRef) -> Result<bool, AllocError> {
  x := Text.make(a, 7);
  y := Text.make(a, 7);
  packet := match try x.insert(DeltaId.make(1, 42), 0, "hello") {
    .Some(b) => b, .None => { return .Ok(false); },
  };
  if ((try y.apply(packet.asStr())) != Apply.Added) return .Ok(false);
  cut := match try y.delete(1, 3) {
    .Some(b) => b, .None => { return .Ok(false); },
  };
  try x.apply(cut.asStr());
  visible := try x.read();
  return .Ok(visible.eqStr("ho"));
}

fn main() -> i32 {
  sys := SystemAllocator.new();
  return match edit(AllocRef.from(&mut sys)) { .Ok(b) => b ? 0 : 1, .Err(_) => 2 };
}
```

- Offsets and lengths are UTF-8 bytes. Inserts and deletes must be nonempty and respect Unicode scalar boundaries. Invalid local edits yield `.None`. Allocation failures propagate as `AllocError`.
- `insert` names the adjacent original bytes, including a tombstone immediately to the right of a visible offset. YATA orders same-origin conflicts by actor and then Lamport timestamp. Its scan keeps an accepted insertion together with its causally dependent edits.
- `delete` names runs of original bytes. A concurrent insert inside the deleted range survives. Deleted bytes remain available to future operations.
- `apply` reports `Added`, `Duplicate`, `Missing` or `Invalid`. Queue a missing operation at the caller and retry after delivering its dependencies. Applying the same insert twice or deleting already-deleted bytes has no further effect. ID collisions with different content are invalid.
- `extend` coalesces typing at the end of the latest insertion while the right neighbor still matches. Only use this for unpublished local typing. Replace the pending packet with the returned packet before sending.
- Keep a caret as `charAt(offset - 1)` and recover its visible position with `offsetAfter`, even after deletion. `charAt` returns `CharId.none()` outside the visible range. `indexOf` uses coordinates including tombstones. Both lookup methods return `.None` on unknown IDs.

## Wire format and storage

Packets match the individual [Silk document operation bodies](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/doc.silk#L1018), including the object ID and tag 1 for insert or 2 for delete. The caller supplies any document envelope, causal graph, persistence or network framing.

`encodeVersion(&mut out)` appends the current Silk text snapshot payload to a byte buffer. `Text.decode(alloc, object, payload)` restores a fresh replica from a complete payload. It checks bounds, UTF-8, fragment coverage, ordering and origin references. The object ID comes from the caller. Use trusted snapshots, since structural validation alone cannot prove that a sender followed YATA.

The port uses linear searches and fragment shifts. A heavily contested origin or full snapshot can take quadratic time. History, including tombstones, remains in memory. Silk's persistent B+ tree, retained historical roots, rich text and garbage collection are outside this module.

## Tests

Run `vel task check crdt_text both` and `vel task optimized crdt_text both` at the repository root. [tests.vel](tests.vel) checks a flat byte model, concurrent typing in both directions, 320 deterministic mixed edits across three replicas, deletion across split fragments, stable carets, duplicated packets, bad ranges, exact wire bytes and a snapshot round trip followed by a new edit.

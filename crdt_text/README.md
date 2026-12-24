# Collaborative text

A Silk port of [the original Silk CRDT text](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/text.silk). It shares `DeltaId` and the unsigned LEB128 codec with [crdt](../crdt). Each replica owns an append-only byte buffer, insertion records and a [persistent B+ tree](../crdt_btree/) of fragments in document order.

## Replication

Each editing session needs a unique actor ID. Issue a new Lamport timestamp above all observed timestamps for each insert. Use the same object ID on every replica. Pass the resulting packet to each peer in causal order.

```silk
import crdt_text { Text, DeltaId, Apply }
import std.mem.allocator { AllocRef }
import std.mem.layout { AllocError }
import std.mem.system { SystemAllocator }

fn edit(a: AllocRef) -> Result<bool, AllocError> {
  var x = Text.make(a, 7)
  var y = Text.make(a, 7)
  var packet = match try x.insert(DeltaId.make(1, 42), 0, "hello") {
    .Some(b) => b, .None => { return .Ok(false) },
  }
  if ((try y.apply(packet.asStr())) != Apply.Added) return .Ok(false)
  var cut = match try y.delete(1, 3) {
    .Some(b) => b, .None => { return .Ok(false) },
  }
  try x.apply(cut.asStr())
  var visible = try x.read()
  return .Ok(visible.eqStr("ho"))
}

fn main() -> i32 {
  var sys = SystemAllocator.new()
  return match edit(AllocRef.from(&mut sys)) { .Ok(b) => b ? 0 : 1, .Err(_) => 2 }
}
```

- Offsets and lengths are UTF-8 bytes. Inserts and deletes must be nonempty and respect Unicode scalar boundaries. Invalid local edits yield `.None`. Allocation failures propagate as `AllocError`.
- `insert` names the adjacent original bytes, including a tombstone immediately to the right of a visible offset. YATA orders same-origin conflicts by actor and then Lamport timestamp. Its scan keeps an accepted insertion together with its causally dependent edits.
- `delete` names runs of original bytes. A concurrent insert inside the deleted range survives. Deleted bytes remain available to future operations.
- `apply` reports `Added`, `Duplicate`, `Missing` or `Invalid`. Queue a missing operation at the caller and retry after delivering its dependencies. Applying the same insert twice or deleting already-deleted bytes has no further effect. ID collisions with different content are invalid.
- `extend` coalesces typing at the end of the latest insertion while the right neighbor still matches. Only use this for unpublished local typing. Replace the pending packet with the returned packet before sending. Call `extendInPlace` when a document already manages its own pending packet. It returns a boolean and skips packet reconstruction.
- Keep a caret as `charAt(offset - 1)` and recover its visible position with `offsetAfter`, even after deletion. `charAt` returns `CharId.none()` outside the visible range. `indexOf` uses coordinates including tombstones. Both lookup methods return `.None` on unknown IDs.

## Wire format and storage

Packets match the individual [the original Silk document operation bodies](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/core/src/doc.silk#L1018), including the object ID and tag 1 for insert or 2 for delete. Use [crdt_sync](../crdt_sync/) for the causal graph, document envelope and network framing.

`encodeVersion(&mut out)` appends the current original Silk text snapshot payload to a byte buffer. `Text.decode(alloc, object, payload)` restores a fresh replica from a complete payload. It checks bounds, UTF-8, fragment coverage, ordering and origin references. The object ID comes from the caller. Use trusted snapshots, since structural validation alone cannot prove that a sender followed YATA.

## History and editing cost

Save a historical view with `var saved = x.version()`. This retains a tree root and the insertion and byte counts in constant time. Later edits copy only shared paths. Even an unpublished extension of the last insertion leaves the saved bytes unchanged.

- `try x.readVersionBytes(saved, &mut out)` appends the visible UTF-8 bytes.
- `try x.encodeAt(saved, &mut out)` appends an original Silk snapshot, including tombstones.
- `var branch = try x.restore(saved)` creates an independently editable replica with its own buffers and indexes. Use a fresh actor for new edits.
- Call `x.release(saved)` once after the last use. Copied handles refer to the same retained root. Keep handles with the originating text and discard every copy after release.

Insertion IDs use a hash index. Tree summaries track visible bytes, total bytes and maximum order labels. Each insertion keeps its first label inline and gains a sorted list of split positions only when fragmented. Caret and origin lookups use binary search and tree seeks. Inserting in a crowded gap redistributes labels in a nearby range.

Appends after the last physical fragment take amortized constant time for fixed-size packets. The appended suffix stays in insertion order. The first interior edit or deletion builds a packed tree in linear time. Subsequent interior edits first incorporate any pending suffix, one tree insertion per pending record. A contested origin may still scan many conflicting fragments. Splitting one heavily fragmented insertion can shift its list of split positions. Releasing old roots makes their nodes reusable. Original bytes and tombstones stay available for future operations.

## Rich text

Import `RichText`, `Expand` and `EMBED` from [crdt_text.rich](rich.silk). Use the recent standard library described in the [root README](../README.md) for slice sorting and hash table reservations.

`RichText.make(alloc, object)` accepts the same local `insert`, `extend`, `delete` and remote `apply` operations as `Text`. Read the underlying text with `text()`. Use `mark(id, offset, length, key, value, expand)` or `unmark(id, offset, length, key, expand)` to change a nonempty byte range. Send the returned tag-3 packet to other replicas. A mark with expansion `.Start`, `.End` or `.Both` covers new text typed at those edges. With `.None` neither edge expands. Mark a newline to store block attributes.

Mark keys and `Attr.key` are unsigned `u64` values. The tag-3 packet and snapshot formats use the same variable-length integer encoding for all keys, including existing 32-bit keys. `EMBED` remains `0xffffffff`.

`insertEmbed(id, markId, offset, data)` inserts U+FFFC with a nonexpanding `EMBED` mark. Send its `insert` and `mark` packets in order. Use fresh, increasing Lamport times.

`spans()` sweeps the visible anchor positions and emits maximal runs. Each run has a byte start and length and a vector of attributes sorted by key. The highest mark ID per key wins, including removals. For an attribute `attr`, read its bytes with `value(attr.mark)`. A renderer can reuse its runs until `revision()` changes. Use `encodeVersion` and `RichText.decode` for the original Silk rich-text snapshot payloads. Revision counters are replica-local and reset when decoding.

For in-memory history, `rich.version()` captures the persistent text root and the current lengths of the mark and value logs. Use `rich.encodeAt(version, &mut out)` to encode exactly that point in time, or `rich.restore(version)` to create an independent, editable replica. Call `rich.release(version)` once when done. The [document API](../crdt_sync/) manages these versions automatically.

## Tests

Run `silk task check crdt_text both` and `silk task optimized crdt_text both` at the repository root. [tests.silk](tests.silk) checks a flat byte model, concurrent typing in both directions, 320 deterministic mixed edits across three replicas, deletion across split fragments, stable carets, duplicated packets, bad ranges, exact wire bytes and a snapshot round trip followed by a new edit. The history test retains snapshots across extensions, 1,024 inserts at a single gap, complete deletion, restoration and further edits on a separate branch.

[replica_tests.silk](replica_tests.silk) ports the seeded two-, three- and five-replica delivery schedules from the original Silk, the 3,000-step flat model and the 6,000-insert relabeling run. It also checks concurrent extended typing, overlapping marks, deletion across marked bytes and embedded data. Each randomized rich-text run compares all replicas' spans and the independent byte-by-byte reference calculation from `spansByScan()`.

Run `silk task bench crdt_text both` to time 4,096 single-byte inserts with immediate remote replay, both at the end and at the midpoint. The two replicas and every packet are rebuilt for each sample.

Local results compare the earlier Silk vector implementation with this version, using the same optimized benchmark and compiler. The table shows milliseconds, taking the median of five alternating runs on one CPU, each reporting the median of seven samples.

| Backend | Workload | Previous Silk | With tree and append suffix |
| --- | --- | ---: | ---: |
| Direct | Append | 4.401 | 2.830 |
| Direct | Middle insert | 73.343 | 41.050 |
| LLVM | Append | 3.835 | 2.393 |
| LLVM | Middle insert | 41.901 | 30.227 |

These timings cover the two insertion workloads on this machine. See [the document benchmark](../crdt_sync/#benchmark) for the comparison with the original Silk on a seeded editing session.

# Persistent B+ tree

Vel port of `lib/crdt/modules/btree/src/tree.silk`. This module is independent
of the text CRDT. Import `crdt_btree { Tree, Root }` and see [tests.vel](tests.vel)
for a working example with counts, visible widths and maximum keys.

## Versions and summaries

`Tree<T, S>.make(allocator, filler, zero, summarize, add)` takes Copy items and
summaries. The filler initializes unused slots. Supply an identity summary,
a function from `&T` to `S`, and an associative, ordered merge function
`add(&mut S, &S)`. These callbacks implement Silk's Item and Summary contracts.

Create a version with `Root.empty()` or `try tree.build(items)`. Use
`snapshot := tree.retain(root)` before editing the original or the snapshot.
Copying a root handle alone does not increment its reference count. Release
each owned version once with `tree.release(root)`. Keep handles in their
originating tree and discard them on release. The arena can reuse their
slots immediately. `root.same(&snapshot)` compares node identities.

- `length` and `summary` return cached totals. `liveNodes` counts all live
  nodes across versions, counting shared nodes once.
- `get` and `try remove` return an optional item. `try set` and `try insert`
  return false for invalid indices. Insert accepts the end position.
  Allocating operations propagate `AllocError`.
- `measureBefore(root, measure, index)` sums an additive unsigned measure
  before the index, clamped to the length.
- `seek(root, measure, target)` returns the item covering the zero-based
  offset and its starting offset in `Position.index` and `Position.before`.
  It skips zero-width items. At or beyond the end it returns the length
  and total measure.
- `seekKey(root, key, target)` returns the first index with key at least
  the target, or the length. Store items in ascending key order and use
  a summary that tracks the maximum u64 key.

## Cost and scope

Fanout is 16. Bulk construction packs levels in linear time. Lookups and
edits follow one path, refreshing summaries along that path on edits.
Edits reserve space for splits and copies before mutating any version.
A unique path is updated in place. Retaining a version takes constant
time. Release reclaims unreferenced nodes without allocating. The arena
and edit path retain capacity until the tree is dropped. Removal discards
empty nodes and collapses unary roots, leaving partially filled siblings
in place as in Silk.

`Node`, `Step` and underscore-prefixed methods are implementation details
exposed for generic specialization. This module does not wire the tree into
`crdt_text`. Tests exercise bulk packing, split boundaries, version isolation,
shared root collapse, key and weighted seeks, and 20,000 deterministic
edits against a vector model. A cross-language performance comparison is
still outstanding.

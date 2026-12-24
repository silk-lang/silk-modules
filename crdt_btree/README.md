# Persistent B+ tree

Silk port of `lib/crdt/modules/btree/src/tree.silk`. The [text CRDT](../crdt_text/)
uses the tree to retain historical fragments. Import `crdt_btree { Tree, Root }` and see [tests.silk](tests.silk)
for a working example with counts, visible widths and maximum keys.

## Versions and summaries

`Tree<T, S>.make(allocator, filler, zero, summarize, add)` takes Copy items and
summaries. The filler initializes unused slots. Supply an identity summary,
a function from `&T` to `S`, and an associative, ordered merge function
`add(&mut S, &S)`. These callbacks implement the original Silk's Item and Summary contracts.

Create a version with `Root.empty()` or `try tree.build(items)`. Use
`var snapshot = tree.retain(root)` before editing the original or the snapshot.
Copying a root handle alone does not increment its reference count. Release
each owned version once with `tree.release(root)`. Keep handles in their
originating tree and discard them on release. The arena can reuse their
slots immediately. `root.same(&snapshot)` compares node identities.

- `length` and `summary` return cached totals. `liveNodes` counts all live
  nodes across versions, counting shared nodes once.
- `get` and `try remove` return an optional item. `try set` and `try insert`
  return false for invalid indices. Insert accepts the end position.
  Allocating operations propagate `AllocError`. Use `leafFrom(root, index)`
  to borrow the contiguous items from the index to the end of its leaf.
  `try prepareSet(&mut root, index)` makes the path writable before a
  batch of updates while leaving the item unchanged.
- `insertCommutative` accepts the same inputs as `insert` when the summary merge is commutative. `setAndAdd(root, index, item, delta)` accepts a caller-supplied summary increment that must make every enclosing summary correct after replacing the item. These operations avoid resumming all siblings during typing.
- `measureBefore(root, measure, index)` sums an additive unsigned measure
  before the index, clamped to the length.
- `seek(root, measure, target)` returns the item covering the zero-based
  offset and its starting offset in `Position.index` and `Position.before`.
  It skips zero-width items. At or beyond the end it returns the length
  and total measure.
- `seekKey(root, key, target)` returns the first index with key at least
  the target, or the length. Store items in ascending key order and use
  a summary that tracks the maximum u64 key.
- `seekKeyMeasured(root, key, target, measure, &mut prefix)` finds the same
  lower bound, returns the borrowed item and writes the measure of all
  preceding items. A miss returns `None` with the full measure.
- `editAndAdd(&mut root, index, delta, edit)` edits a leaf in place after
  copy-on-write and adds the supplied delta to each summary along the
  path. The callback must change the leaf summary by exactly that amount.

## Cost and scope

Fanout is 16. Bulk construction packs levels in linear time. Lookups and
edits follow one path, refreshing summaries along that path on edits.
Edits reserve space for splits and copies before mutating any version.
A unique path is updated in place. Retaining a version takes constant
time. Release reclaims unreferenced nodes without allocating. The arena
and edit path retain capacity until the tree is dropped. Removal discards
empty nodes and collapses unary roots, leaving partially filled siblings
in place as in the original Silk.

`Node`, `Step` and underscore-prefixed methods are implementation details
exposed for generic specialization. Tests exercise bulk packing, split boundaries, version isolation,
shared root collapse, key and weighted seeks, and 20,000 deterministic
edits against a vector model. See the [document benchmark](../crdt_sync/#benchmark) for a cross-language comparison of a text editing workload.

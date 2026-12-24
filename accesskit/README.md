# AccessKit for Silk

An independent package adapted from [the original Silk AccessKit](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/accesskit), based on AccessKit 0.25. See [AUTHORS](AUTHORS), [LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE) and [LICENSE.chromium](LICENSE.chromium).

Add `accesskit = { path = "../accesskit" }` under `[dependencies]` in a neighboring package. Import the public types from `accesskit`.

## Publishing a tree

* Use `Node.make(allocator, role)` and the generated property accessors in [schema.silk](schema.silk). The node owns strings, custom actions, relationships and text metrics. The schema covers 182 roles, 22 actions, 18 flags, typed optional attributes, text selections, transforms, colors and geometry. IDs are unsigned 64-bit integers. Use `ActionRequest.make(action, id)` for a request without data.
* Start with `TreeUpdate.make(allocator, focusId)`. Supply `update.tree = .Some({ .root = rootId })` for the first update. Push the nodes in any order. For further updates push every changed node in full and omit unchanged nodes. Remove a branch by replacing its parent's children. The update borrows toolkit strings until applied. The consumer copies them. Action value strings are borrowed for the call.
* `encode(&update, &mut buffer)` appends the browser mirror's JSON representation. It uses decimal strings for IDs and rounds geometry to hundredths. The mirror exposes the same subset of fields as the original Silk's encoder. Nonfinite coordinates and magnitudes too large for the fixed-point representation encode as zero.

## Consuming an update

`Tree.make(allocator, hostFocused)` creates an empty consumer. `tree.update(update)` consumes the update. A false result indicates invalid structure, missing focus, duplicate IDs, unreachable updates or an unsupported subtree ID. Allocation failure returns an error. The previous tree stays available in either case.

The consumer keeps the tree in preorder and indexes application IDs with a hash map. Use `index(id)` and check for `NO_INDEX` before calling `entry(i)`, `node(i)`, `parent(i)`, `end(i)` or geometry queries. The root is at index zero after the first update. The subtree range is `[i, end(i))`. Indices and borrowed values expire at the next successful update. `delta()` gives added, updated and removed application IDs and the focus change. Added IDs are in preorder after the update. Updated IDs are in preorder too, followed by the old and new focus when focus moved. Like AccessKit, a node counts as updated when its data, its parent or its position among its siblings changes.

Updates are incremental. The consumer finds the smallest subtree whose structure changed, walks only that subtree, and patches nodes outside it in place. Node data stays in storage slots. A structural change moves the small per-node preorder records after the changed subtree as one block, and `index(id)` corrects stored positions through a short log of recent shifts. When the changed subtree holds most of the tree, or the root changes, the consumer rebuilds the whole tree. `setIncrementalUpdates(false)` makes every update a full rebuild, for tests and benchmarks.

## Upstream API

[node.silk](node.silk) and [text.silk](text.silk) port the node and text API of the original Silk AccessKit's consumer, and through it of AccessKit's `accesskit_consumer`.

* `NodeRef.make(&tree, index)` wraps an index. It has the upstream node methods: navigation, filtered navigation and `FilteredCursor`, transforms and bounds, hit testing, focus, names, values, roles, actions, relations and inherited text attributes.
* `CommonFilter`, `CommonFilterWithRootException` and `TextRunFilter` follow upstream, including the clipping heuristic that keeps the first filtered sibling of a clipped node.
* Name computation follows upstream in `NodeRef.label` and `Tree.writeLabel`: the node's own label, or else the names of its labelled-by nodes, or of its descendant labels for roles that take their name from their content. A label node gives its value. `Tree.label` keeps its earlier meaning for existing callers, with a fallback to descendant text.
* `Position`, `Range` and `WeakRange` move by character, word, line, paragraph, page, document and format, and report text, bounding boxes and text attributes as `RangeValue`. Node text methods are free functions because modules cannot import each other: `documentRange(node)`, `textSelection(node)`, `textPositionAtPoint(node, point)`, `lineRangeFromIndex(node, line)` and the global index conversions.
* Subtree grafts work as upstream. A node with a `treeId` hosts the subtree whose updates carry that tree ID. Subtree IDs are rewritten into the high 16 bits of the node ID. Focus on a graft node follows the subtree's focus.

The older `TextDocument` API in [text_ranges.silk](text_ranges.silk) stays for the Linux adapter.

### Differences from upstream

* There is no change handler. `delta()` holds the changes of the last update.
* `NodeRef` borrows the tree and holds a preorder index, so it expires at the next update. `compareTreeOrder` compares preorder indices.
* Calls that trap upstream return false or None here. For example, `Range.setStart` with a position in another node leaves the range unchanged and returns false, and `Range.boundingBoxes` gives no boxes when character metrics are shorter than a run.
* A text run without character lengths counts Unicode scalars, where upstream counts no characters.
* The children of a graft node include the root of its subtree.
* `toolkitVersion()` returns an empty string when there is none. `hasToolkitVersion()` tells the cases apart.
* `TextRunFilter` includes hidden runs, as upstream does. The older `TextDocument` skips them.

The consumer resolves active descendants, supports host focus changes, inherited affine transforms, hit testing, hidden subtree and generic-container filtering, accessible labels and password masking. See the [Linux AT-SPI adapter](unix/README.md) for publication and SilkUI integration. See the [macOS and Windows adapters](desktop/README.md) for native AppKit and UI Automation providers.

## Performance

`silk run --target bench --backend=llvm -O3` builds a tree of 100,101 nodes: a window with 100 groups of 1000 leaves. It then applies 1000 updates that each change one leaf's label, and 1000 updates that each add or remove one leaf of a group. The same program, written in the original Silk against the original Silk AccessKit's consumer and built with `--release`, gave the original Silk numbers. Times are per update, on one machine. The original Silk and Silk are medians of five runs, and full rebuilds come from one run. Single runs vary by about 20%.

| | Original Silk | Silk | Silk, full rebuilds |
| --- | --- | --- | --- |
| First update | 139 ms | 160 ms | 200 ms |
| Label change | 2.4 us | 2.2 us | 40 ms |
| Leaf added | 252 us | 178 us | 44 ms |
| Leaf removed | 249 us | 174 us | 42 ms |

A label change costs the same in both. A structural change costs less in Silk. Both walk the children of the changed group. The original Silk keeps no preorder. Silk finds the old index of each kept child by following the old children in preorder, without a hash lookup. It then moves the preorder records after the group as one block of 16 bytes per node, so that step is still linear in the size of the tree but small.

## Verification

Run `silk run --target tests --backend=direct` here, then repeat with `--backend=llvm` and with `--backend=llvm -O3 --cfg allocChecks`. [Tests](tests.silk) adapt all seven upstream schema tests, including the exact JSON fixture, and exercise consumer navigation, focus, names, masking, transforms, update deltas and rejection of cycles. [upstream_tests.silk](upstream_tests.silk) ports all 14 consumer tests of the original Silk AccessKit's `tests.silk`. [incremental_tests.silk](incremental_tests.silk) sends 6000 random updates to an incremental tree and to a rebuilding tree and checks that their nodes, filtering, deltas and focus agree.

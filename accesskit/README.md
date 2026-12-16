# AccessKit for Vel

An independent package adapted from [Silk AccessKit](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/accesskit), based on AccessKit 0.25. See [AUTHORS](AUTHORS), [LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE) and [LICENSE.chromium](LICENSE.chromium).

Add `accesskit = { path = "../accesskit" }` under `[dependencies]` in a neighboring package. Import the public types from `accesskit`.

## Publishing a tree

* Use `Node.make(allocator, role)` and the generated property accessors in [schema.vel](schema.vel). The node owns strings, custom actions, relationships and text metrics. The schema covers 182 roles, 22 actions, 18 flags, typed optional attributes, text selections, transforms, colors and geometry. IDs are unsigned 64-bit integers. Use `ActionRequest.make(action, id)` for a request without data.
* Start with `TreeUpdate.make(allocator, focusId)`. Supply `update.tree = .Some({ .root = rootId })` for the first update. Push the nodes in any order. For further updates push every changed node in full and omit unchanged nodes. Remove a branch by replacing its parent's children. The update borrows toolkit strings until applied. The consumer copies them. Action value strings are borrowed for the call.
* `encode(&update, &mut buffer)` appends the browser mirror's JSON representation. It uses decimal strings for IDs and rounds geometry to hundredths. The mirror exposes the same subset of fields as Silk's encoder. Nonfinite coordinates and magnitudes too large for the fixed-point representation encode as zero.

## Consuming an update

`Tree.make(allocator, hostFocused)` creates an empty consumer. `tree.update(update)` consumes the update. A false result indicates invalid structure, missing focus, duplicate IDs, unreachable updates or an unsupported subtree ID. Allocation failure returns an error. The previous tree stays available in either case.

The consumer indexes application IDs with a hash map. Use `index(id)` and check for `NO_INDEX` before calling `entry(i)`, `node(i)`, `parent(i)`, `end(i)` or geometry queries. The root is at index zero after the first update. The subtree range is `[i, end(i))`. Indices and borrowed values expire at the next successful update. `delta()` gives added, updated and removed application IDs and a focus change flag. The consumer traverses reachable nodes iteratively and moves unchanged payloads without copying their buffers. It still rebuilds traversal metadata on incremental updates.

The consumer resolves active descendants, supports host focus changes, inherited affine transforms, hit testing, hidden subtree and generic-container filtering, accessible labels and password masking. See the [Linux AT-SPI adapter](unix/README.md) for publication and SilkUI integration. See the [macOS and Windows adapters](desktop/README.md) for native AppKit and UI Automation providers. Subtree grafting, custom filtered cursors, clipping heuristics, full name computation, and general-purpose rich text range movement and hit testing remain open. No comparative performance claim has been established.

## Verification

Run `vel run --target tests --backend=direct` here, then repeat with `--backend=llvm`. [Tests](tests.vel) adapt all seven upstream schema tests, including the exact JSON fixture, and exercise consumer navigation, focus, names, masking, transforms, update deltas and rejection of cycles.

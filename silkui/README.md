# Headless Silk UI

A retained single-root tree, interaction model and variable-height list controller ported from [ui-tree](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/tree) and [ui-protocol](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/protocol). [Tests](tests.vel) exercise a mutation client, focus traps, composite widgets, event paths and a 10,000-row list.

## Using the tree

1. Give `Tree.make` a mutable slice of `silkui.Node` and a shared slice of `silkui.event.KeyRule`. IDs are indices into this storage. Zero is valid and `NONE` is reserved. The caller owns all strings, including labels, text and key names. Keep them alive while the tree uses them.
2. Use `create`, `setRoot`, `append` and `insertBefore`, or submit a slice of `Mutation` to `apply`. A failure gives the first invalid index and reason. Earlier changes remain applied. Only boxes accept children. Removing detaches a subtree, destroying invalidates all its nodes. The client can explicitly reuse destroyed IDs.
3. Set computed styles and text measurements from [layout](../layout/). Call `frame` with scratch space for one `layout.Node` per attached node. It computes border boxes for `bounds` and reverse-order `hitTest`. Unchanged geometry and viewport reuse the complete frame. Dirty frames rebuild the compact layout tree. Supply new measurements when text changes.
4. Configure listeners, tabindex, role, disabled/inert state, focus traps, labels, and key-rule ranges through `Behavior`. Call `listens`, take a snapshot with `path`, then use `Propagation.over(kind, path)` for capture, target and bubble. Pass `defaultPrevented()` to `press` or `finishKey`. Both `release` and `finishKey` return the click target or `NONE`. The client delivers the event. Key rules resolve from the target upwards, with the first matching rule on a node taking precedence.
5. Tab order uses positive groups then document order. Arrow, Home and End navigation respects nested composite widgets and orientation. Menus, trees and listboxes support single ASCII character typeahead. Use `setPointerCapture` to redirect a primary press and `cancel` to abort it.

## Virtual lists

Use a bounded vertical box with no padding, and box rows without vertical margins. Keep one `VirtualList` per port. Configure its count and options and set its viewport. Mount the indices in `requested()`, call `Tree.bind` with all direct children in logical order, then `frame` and `settle`. Repeat with `virtualIndices` after scrolling, resizing, or when geometry or the requested indices change. A successful `settle` reports whether positions changed. A missing result means the port needs a valid binding and frame. Focus, active descendant and browse cursor can retain three separate rows outside the visible range. Set the last two through `setVirtualTargets`. Move focus before deleting its row, or detach the controller with `clearList`.

Uniform lists seek without per-row storage. The first changed measurement builds a Fenwick tree. Prefix queries, seeking and updates then take logarithmic time. `measure` takes the box height excluding the gap. `remap` preserves measurements and the scroll anchor across count changes using common row IDs. Revisions and width changes discard measurements. The [benchmark](bench.vel) validates and times uniform and measured seeks over 65,536 rows.

## Remaining scope

This subset computes geometry and interaction. It has no scene painting, resource loading, window or browser host, JS bridge, accessibility publisher, inspector, transport, or build/packaging pipeline for UI apps. Image, icon and canvas kinds carry geometry only. Multiple roots, CSS state and stylesheet resolution, animations, anchored popups, full stacking and clipping, general scrolling, rich text, automatic shaping, text editing, selection, clipboard, IME, touch, gesture handling, queued event payloads, and native host requests remain open. The layout module's depth and CSS limitations apply.

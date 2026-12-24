# Compact retained UI documents

Use `silkui.compact.Document` to keep multiple documents resident when only a
few need layout at once. The existing `silkui.Tree` API remains available for
applications that retain mutable runtime state, including editor and focus state.

Pass caller-owned node, identity, selector key and bucket slices to
`Document.make`. Node IDs index both node and identity storage. Allocate one key
per distinct tag and class pair. Identical pairs share a reference-counted entry.
Keep borrowed strings and attribute storage alive for the lifetime of the document.

Pass shared layout styles to `frame` and the matching paint table to `paint`.
The style index supplied to `create` selects both. Call `invalidate` after
editing an external layout style. An unchanged frame skips layout. On a changed
frame, provide dense UI node and layout scratch slices, sized for the document.
Reuse the scratch across documents after each frame. Bounds, paint order, clipping,
hit testing and box and glyph painting remain available without that scratch.

For ordinary CSS selectors or runtime access, `materialize` builds a dense tree
and optional identity slice on demand. Changes to this temporary tree do not
write back to the compact document. The memory savings apply to retained data.
Peak memory during layout includes the dense workspace and pooled styles.

See [compact_tests.silk](compact_tests.silk) for an example of sharing keys, recycling
slots and rendering from retained geometry.

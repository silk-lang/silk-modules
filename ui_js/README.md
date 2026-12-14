# JavaScript UI calls

This optional package connects [SilkJS](../silkjs/) to the [SilkUI tree](../silkui/). It borrows the same tree and VM types as the root facade. The [executable example](main.vel) builds an ES module with the generated prelude, executes it through the native host, applies the recorded operations and verifies the resulting tree.

Run these commands from this directory.

```sh
vel run --backend=direct --cfg allocChecks
vel run --backend=llvm -O3 --cfg allocChecks
```

Append application code to the buffer from `prelude(a)`. Pass the resulting module through `Bridge.run` and call `apply` with a fresh tree, per-node `InlineStyles` storage and CSS metrics. Keep the VM alive and unchanged while the tree or style storage borrows its strings. `apply` reports the first failed operation and leaves earlier operations in place. `attributeValue` looks up the last recorded string attribute for a node ID, including name aliases and explicit removals. It reads the command log and has no knowledge of tree operations performed outside the log.

[The bridge](bridge.vel) covers creation, insertion, reparenting, removal, destruction, text, listener flags, basic focus and capture, scrolling, state-specific inline style and a subset of attributes. It uses a synchronous buffer and expects integer node IDs. The [conversion layer](calls.vel) handles ARIA role fallbacks, HTML attribute validation, cursor names, input marks and atoms, binary text, pointer bits, event codes, BigInt argument strings and base64 wrapping for Vel compiled sheets. The compiled sheet format is Vel-specific.

Remaining work includes automatic restyling on interaction, selector integration for recorded attributes, complete form state, batched stylesheet updates, event callbacks into JS, frame scheduling, motion, rich editing, Markdown, GPU and browser bindings, and the original application examples.

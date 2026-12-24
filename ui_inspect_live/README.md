# Inspecting retained SilkUI trees

Use this adapter with a live `silkui.Tree` and the [protocol package](../ui_inspect/). Queries walk a subtree in document order. `queryFirst` and `queryAll` match ARIA names using the same descendant traversal as the accessibility snapshot, including names split across children. Supply a `Targets.testId` callback for host-owned test IDs.

* `hitPath` reports the element path. `pick` can select an individual text fragment. Synthetic inputs use the visible portion of a target and skip covered or scrolled-out targets.
* `view.inspectNode` includes layout boxes, listener flags and current states. Pass a `Details` record with the host's declarations per state and the inspector's edits, and `cascade.Sources` with the stylesheets and the node's selector path. The style section then lists each state's block, the edits and the matching rules, highest priority first, and marks hidden declarations `/* overridden */`. `cascade.rulesJson` writes the same rules for the `styles` command.
* [computed.silk](computed.silk) cascades the node's and its ancestors' blocks into computed longhands (`fromBlocks`). Without declarations, `usedDeclarations` derives them from the used layout style and paint.
* [describe.silk](describe.silk) writes the original Silk's `describe` text for `snapshot`, with optional paint styles.
* `overlay.Overlay.compose` draws a highlight or a selection ring into a caller-owned premultiplied RGBA frame. Pass a copy to preserve a retained frame. `Overlay.composeScene` does the same for a `graphics.ui_scene` frame: it replays the frame into a second scene and appends the highlight layer, so a GPU host can draw both in one pass. The adapter exposes the single border box available per node in `silkui.Tree`.
* [Loom replay](../loom/replay.silk) captures mutations, inputs, frame boundaries, event checkpoints and time advances, including text in mutable source buffers.

Run from the repository root with either backend.

```sh
silk --root . --backend=direct -O3 --cfg allocChecks -o build/inspect-live ui_inspect_live/tests.silk
build/inspect-live
silk run --target loom-host-tests --backend=direct -O3 --cfg allocChecks
```

## Inspector goldens

Run this standalone comparison from the repository root with the original Silk modules checkout at `../modules`.

```sh
silk --root . --backend=direct -O3 --cfg allocChecks -o build/inspect-goldens ui_inspect_live/goldens.silk
build/inspect-goldens
```

[The golden test](goldens.silk) builds the retained tree and serializes the Archive button, nested scroll box and first nested text node. The [computed declaration adapter](computed.silk) takes the node's and parent's resolved longhands and emits properties in inspector order. The test compares the result byte for byte with the upstream `inspect.txt`. A second check compares `describe` lines with the upstream `inbox.txt`. That line leaves out `font-size=14 font-weight=700`, because `silkui.paint.Paint` has no font size or weight.

For the visual comparison the test takes [an unmarked inbox](inbox@2x.png) as the application frame. Silk constructs a separate retained layer with the selection ring, wash and outline through `Overlay.paintHighlight`. The CPU compositor draws that layer over the frame and the test checks every channel against the upstream `highlight.png` within tolerance 2. This isolates inspector rendering from the host's font and layout renderer.

The unmarked frame is a 720 × 880 CPU snapshot from an isolated copy of `silk-ui/modules/inspect/tests/src/goldens.silk` (source SHA-256 `446c979e220501dd75ec166d171f74e2f200fa78ed0470f436a1942c47098410`). To reproduce, remove the two `run highlight.*.append` statements in the isolated copy and make the empty highlight immutable. Run `goldenHighlightAndInspectBody` with the system allocator under the original Silk 0.1.0-dev.122 and `SILK_UPDATE_GOLDENS=1` from a temporary directory containing `modules/inspect/tests/goldens`. Save the generated PNG there as `inbox@2x.png`. Leave the original golden files unchanged.

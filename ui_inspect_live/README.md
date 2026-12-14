# Inspecting retained SilkUI trees

Use this adapter with a live `silkui.Tree` and the [protocol package](../ui_inspect/). Queries walk a subtree in document order. `queryFirst` and `queryAll` match ARIA names using the same descendant traversal as the accessibility snapshot, including names split across children. Supply a `Targets.testId` callback for host-owned test IDs.

* `hitPath` reports the element path. `pick` can select an individual text fragment. Synthetic inputs use the visible portion of a target and skip covered or scrolled-out targets.
* `view.inspectNode` includes layout boxes, listener flags and current states. Pass a `Details` record with the host's source declarations and computed styles. Without those declarations the computed section shows the used content dimensions.
* `overlay.Overlay.compose` draws a highlight or a selection ring into a caller-owned premultiplied RGBA frame. Pass a copy to preserve a retained frame. The adapter exposes the single border box available per node in `silkui.Tree`.
* [Loom replay](../loom/replay.vel) captures mutations, inputs, frame boundaries, event checkpoints and time advances, including text in mutable source buffers.

Run from the repository root with either backend.

```sh
vel --root . --backend=direct -O3 --cfg allocChecks -o build/inspect-live ui_inspect_live/tests.vel
build/inspect-live
vel run --target loom-host-tests --backend=direct -O3 --cfg allocChecks
```

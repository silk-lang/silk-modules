---
name: Loom view conversions to loom.ui
description: Read before converting Loom examples/components/apps to declarative loom.ui views or touching their goldens
---
From work "Convert Loom views to the new core", Dec 16-17 (verify).

- Upstream goldens (modules loom/modules/{loom,loom-components,devtools}/tests/goldens) are ui-tree `describe` text with styles + CPU PNG; `sh loom/check goldens` compares them (needs xvfb-run, VK_ICD_FILENAMES lvp). Quick loop: in loom/examples/native `silk build --target loom_examples_native --backend=direct -O3 && xvfb-run -a python3 goldens.py --strict`.
- Upstream id rules, now in loom/ui.silk (PR 82): ids monotonic (nextId), children diffed last-to-first, new subtrees pre-order forward, view root = tree root #1 with root style (flex column, 100%, border-box), overlays under a lazily created zero box testId="overlay" appended to root, each overlay a zero-size absolute wrapper.
- loom/ui_describe.silk = port of ui-tree describe (text width = min(bounds, measurement.maxWidth); `anonymous()` options drop ids for DevTools goldens). loom/ui_paint.silk paints a tree into loom.native_canvas Canvas (placeholder = text color at half alpha, line-through via Canvas.strike).
- Native example: declared.silk `Scene<A,M>` = Host + static Tree storage (512) + one Noto Sans TextMeasurer; app.silk `counted` (Counter) and `listed` (Todo). Runtime for a Host-driven view must mount with now=0 (RequestFrame seconds clock), else Failure.Runtime; fixtures advance time with RequestFrame(host.now + s) and App.window holds later platform frames at host.now (else ClockReversed).
- Todo: saves are Inbox.request("save", count); App.saves answers with Message.Saved via the window Store.
- Inline text: silkui Tree.inlineRuns (set by loom.ui renderAt) lays a block with >=2 text-only children as a wrapping row; texts after a sibling keep leading-space width. Turning it on for all silkui trees breaks silkui list marker tests.
- Done: Counter and Todo (all 5 goldens exact), gallery (PR 82, merged 0c002ee: loom/ui_components.silk + loom/examples/gallery_ui.silk, native `--ui` flag), navigation/Notes/Mirror (loom-navigation-notes-mirror.md), DevTools (loom-devtools-ui.md), guide apps (loom-guide-shots.md).
- No upstream view uses CSS grid templates, so grid track projection is not needed for conversions.
- Gotchas: `var r: Reply<M> = {}` zero-fill with non-Copy M gives V0083 "requires unsafe" at main.silk:1:1; spell fields out. `u2` etc. are type names, not identifiers. A struct holding `str<'static>` fields (Theme) inside the model A gives V0075 at <unknown> pointing at the `Driver.declarative(..., view)` line; build Theme in the view instead. `switch` is a keyword. Upstream describe rounds in f32 (writeNumber), and anchored matchWidth is the popup's border box. View style strings accumulate per node up to 512 bytes in Node.styleFor (silently truncated beyond).

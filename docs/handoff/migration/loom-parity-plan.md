# Loom parity: inventory and plan

Written 2026-12-16 by the "Bring Loom to parity" thread. Port: silk-modules main 1834d06. Upstream: silk-lang/modules f87d615, `loom/`.

## What already passes (Linux x86-64, Silk release 690, Direct and LLVM)

`loom/neg/check`, `sh loom/check unit-tests|check-packages|http-test|browser|native|goldens`, every Ghostty package test, `loom-ghostty --check`, `sh loom/check terminal llvm`. silk-modules PR 22 puts all of these in CI. Upstream `$ORIGINAL_SILK test` in `loom/modules/loom/tests` passes 54 tests with silk v0.1.0-dev.119.

## The core gap

Upstream Loom is a retained-tree framework: `View<M>`/`Node<M>` chainable builder (view.silk, ui.silk), a diff of node descriptions into ui-protocol `Mutation`s (ui.silk, diff.silk), event slots and `Reply<M>`, `Component<Props, Message, Output>` with `Cx<M, O>` commands on fibers (component.silk, cx.silk, instances.silk, fibers.silk), and hosts that run one view in a window, a WebGPU canvas or the DOM. About 15,000 lines in `modules/loom/src`.

The port has a static `Html` builder, a typed `Runtime<Model, Message>` and keyed sibling reconciliation, but no path from a view to retained mutations. Its README lists "automatic conversion from HTML views to retained mutations" and "automatic component-to-tree generation" as open. As a result the native demos, gallery, reader, inspector scenes and DevTools draw with hand-placed canvas coordinates and hard-coded accessibility node IDs (`loom/examples/native/views.silk`) so that they match the upstream golden images. They pass the goldens, but an application cannot write one view and run it natively. This is what "remaining view conversions" means in practice.

## Work split

1. Core declarative view (this thread): port `View<M>`/`Node<M>`, the node-tree diff to `silkui.Tree` mutations, event slots and replies, and `Component`/`Cx` on top of the existing runtime. Port upstream `view_tests`, `slice_tests` and the ui diff tests.
2. Terminal (separate thread, independent): upstream `ghostty/src/view.silk` is 1,255 lines and the port's view, screen and Loom adapter are about 720. Bring selection gestures, mouse reporting, scrollback, autoscroll, IME and copy to parity with upstream tests; add the macOS PTY and Windows ConPTY paths from `demo/src/pty.silk` (compile them for those targets); italics, fallback glyphs and underline styles in the renderer.
3. View conversions (after item 1 lands): rebuild loom-components (16 files, 4,806 lines upstream), loom-navigation, examples, Notes, Mirror and DevTools (13,445 lines upstream) on the declarative core, replacing the hand-drawn native scenes while keeping the goldens passing.
4. Performance (after item 1): port `silk-ui/xbench/apps/silk-loom` CPU suite to Silk and compare with the original Silk build, recorded like `porting/VERIFICATION.md`.

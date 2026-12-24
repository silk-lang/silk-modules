# Silk UI

A retained tree with optional multiple roots, event dispatcher, editor, variable-height list controller and CPU renderer ported from [ui-tree](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/tree) and [ui-protocol](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/protocol). [Tests](tests.silk) exercise a mutation client, focus traps, composite widgets, event paths and a 10,000-row list.

## Using the tree

1. Give `Tree.make` a mutable slice of `silkui.Node` and a shared slice of `silkui.event.KeyRule`. IDs are indices into this storage. Zero is valid and `NONE` is reserved. The caller owns all strings, including labels, text and key names. Keep them alive while the tree uses them.
2. Use `create`, `setRoot`, `append` and `insertBefore`, or submit a slice of `Mutation` to `apply`. A failure gives the first invalid index and reason. Earlier changes remain applied. Only boxes accept children. Removing detaches a subtree, destroying invalidates all its nodes. The client can explicitly reuse destroyed IDs.
3. Set computed styles and text measurements from [layout](../layout/). Call `frame` with scratch space for one `layout.Node` per attached node. It computes border boxes for `bounds` and reverse-order `hitTest`. Unchanged geometry and viewport reuse the complete frame. Dirty frames rebuild the compact layout tree. Supply new measurements when text changes.
4. Configure listeners, tabindex, role, disabled/inert state, focus traps, labels, and key-rule ranges through `Behavior`. Call `listens`, take a snapshot with `path`, then use `Propagation.over(kind, path)` for capture, target and bubble. Pass `defaultPrevented()` to `press` or `finishKey`. Both `release` and `finishKey` return the click target or `NONE`. The client delivers the event. Key rules resolve from the target upwards, with the first matching rule on a node taking precedence.
5. Tab order uses positive groups then document order. Arrow, Home and End navigation respects nested composite widgets and orientation. Menus, trees and listboxes support single ASCII character typeahead. Use `setPointerCapture` to redirect a primary press and `cancel` to abort it.

## Multiple roots

Use [`Roots.make(a, nodes, rules)`](roots.silk) for several windows sharing one node ID space. The existing `Tree.make` path still works independently. Both APIs borrow node storage, rules and strings for their lifetime.

* Call `mutate` or `apply` with normal tree mutations. `SetRoot` opens root zero. Use the `OpenRoot(id, node, options)` mutation or `openRootWith` on a detached node to add another viewport, and `UpdateRoot(id, options)` to change its request. [`RootOptions`](root_protocol.silk) carries a borrowed title, an optional size and position, resizability, a parent and a kind (window, panel or embedded). `rootOptions(id)` returns the latest request. Each open root reserves its top node until `CloseRoot` or `closeRoot`, which leaves the detached subtree available for reuse. A close request alone leaves the root intact. Set `support` before opening roots to say what the backend can show. The default lays out any number of surfaces. `RootSupport.single()` reports `Failed` for any root past the first, and `RootSupport.windows(n)` admits `n` roots in all. A single `Tree` accepts the root mutations for `FIRST_ROOT` only.
* `SetListeners` and `SetPassiveListeners` replace a node's listener flags. `SetPointerCapture` and `ReleasePointerCapture` capture the pointer during a press and queue the capture records. `ScrollIntoView` reveals a node. `SetValue` (with the revision the client last saw), `ForceValue` and `SetSelection` go to the input's editor, which queues the same records as the original. They fail with `WrongKind` for other nodes. A single `Tree` has no editors, so there `SetValue` and `ForceValue` set the input's initial value.
* Root events are `CloseRequested`, `Resized`, `Focused`, `Blurred`, `ScaleChanged`, `AppearanceChanged` and `Failed`. A pending event replaces an earlier one of its class for the same root. Focus and blur share a class.
* `frameRoot(id, scratch, width, height, time)` selects a window and advances its runtime using seconds. Each window keeps its own viewport, focus, capture, layout state and revision. A batch restores the previous selection. Moving a subtree invalidates both owners. Call `invalidateAll` for shared resources such as a font change. `sceneOf` returns the last frame's ordered node IDs, generations and border boxes. The host supplies paints and any per-window renderer resources. `statsOf` reports whether layout and the retained geometry could be reused.
* `dispatchTo` routes pointer input to a window and falls back to the current one for closed IDs. `reportRoot(id, .Focused)` routes future keyboard, editing and IME input through `dispatch` to that window. Editor state belongs to its runtime. Commit an edited value to the tree before moving the input between windows.
* Iterate `nextEvent(NONE, &mut cursor)` and `nextReport(NONE, &mut cursor)` with independent cursors starting at zero. Event paths are captured at dispatch. Resolve string spans and service host requests through `runtimeOf(event.root)` before `clear(NONE)`. Setting a root aside excludes it from merged reads and clears. Its client can pass an explicit root ID to read and clear its own queue. Restart cursors after clearing. Repeated pending resize and focus reports keep the latest value.

[The eight root tests](roots_tests.silk) adapt [the original multi-window cases](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/tests/src/roots.silk). They run as part of `silkui/tests.silk` on both backends.

### A window for each root

[`RootWindows`](root_windows.silk) gives each root past the first an OS window of its own, as [ui-tree-window's host](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/window/src/host.silk) does. Make it with the ID of the window the host opened for the first root, then call `sync(&mut roots, &mut platform, docked)` after each batch. It opens a window with the root's title, size and resizability, retitles or resizes it after an `UpdateRoot`, and closes the windows of closed roots. A window that cannot open closes its root and reports `Failed`. The `docked` root, or `NONE`, is drawn in the first window and gets none. Position, parent and kind are not applied because the window layer has no call for them.

Pass every platform event to `report`. It turns size, scale, focus and close requests into root events for the window's root, and sends appearance changes to all roots. Use `routeOf(event)` to find the root that should receive an event's input. Closing a window only reports `CloseRequested`. The client closes the root or keeps it. `HeadlessPlatform` and `X11Platform` implement `WindowSystem`. [The lifecycle tests](root_windows_tests.silk) run in `ui-host-tests`.

### Shared window host

[`WindowHost`](window_host.silk) runs any client that implements `WindowClient` in native windows, like `runWindow` in ui-tree-window. The client creates its nodes and opens its first root in `start`, reads records and root events in `pump` and clears what it read, advances timers in `tick`, and paints a root that the host has just framed in `paint`, as premultiplied `0xRRGGBBAA` pixels. `closing` can keep the first window open and `quitting` ends the loop. The host opens the first window, gives every other root a window through `RootWindows`, translates input to the root of the window it arrived in, frames each root when its window asks, and presents the pixels. `handle` processes a single event for hosts with their own loop.

A client can paint into a retained scene instead. The host calls `scene` with the window's `Retained` before `paint`. A client that returns true has painted `retained.scene`, usually with `retained.painter` (a [`ScenePainter`](scene_paint.silk)), and the painter's `ports` list its scroll containers. The host draws that scene. A wheel over a port then moves the port's scroll group and presents the window again at once, innermost port first and chaining outward, without asking the client to paint, as ui-tree-window's render thread does. It does this only when nothing on the hit path has a wheel listener that is not passive or prevents the wheel. The wheel still reaches the tree, which takes over the offset when the client next paints. `stats.scrolled` counts frames the host scrolled itself. The host keeps each finished frame in `retained.previous` (it swaps the two scenes before the client paints), and `retained.paintTree(tree, styled, shaping, system, viewport, roots, bars)` paints with `paintReplaying` against it, so subtrees that did not change are copied from the last frame instead of painted again, as paint.silk's PaintCache does in ui-tree-window.

Call `runWindow(a, &mut client, &mut roots, scratch, HostOptions.make(title, width, height))` from a native app. It opens X11 windows. With `SILK_UI_BENCH=<frames>` it runs `bench` instead, with no window system, and prints on standard error the first frame's start-to-layout, layout and paint times, then the mean tick, layout and paint milliseconds for every 120 frames, as the original `SILK_UI_BENCH` run does. `SILK_UI_BENCH_X` and `SILK_UI_BENCH_Y` move the pointer there halfway through. [The host tests](window_host_tests.silk) drive a counter through clicks, a second window, close requests and a bench run on the headless platform, and on X11 with `--cfg clipboardX11`.

## Stacking and Chromium parity

The [browser comparison](parity/) replays the seven upstream interaction and layout cases in Chromium. Use `nextInTree` for document order, and `nextInPaint` starting at the root for painting a ready frame. The hit test walks paint order backwards. The root background is painted first and its hit target is in flow above negative layers.

Set a box's integer level with CSS `z-index` or `Tree.setZIndex`. Use `.None` for auto. The minimum signed 32-bit value is reserved for auto. Explicit levels apply to positioned boxes, flex items and grid items. Fixed and sticky boxes also form contexts, as do boxes with opacity below one, transforms, filters, blending, isolation, `transform-style: preserve-3d`, layout or paint containment (including `strict`, `content` and `content-visibility: hidden` or `auto`) and a `will-change` that names one of these properties or `z-index`. Positioned auto boxes keep their in-flow children while their positioned descendants participate in the enclosing context. Negative levels precede in-flow content, followed by auto and zero, then positive levels. Ties preserve tree order. [The implementation](stack.silk) reuses the layout scratch after publishing bounds. Ordinary static layouts skip the stacking pass. Ordered groups are linked in linear time. Out-of-order groups use a stable merge sort with no heap allocations.

## Virtual lists

Use a bounded vertical box with no padding, and box rows without vertical margins. Keep one `VirtualList` per port. Configure its count and options and set its viewport. Mount the indices in `requested()`, call `Tree.bind` with all direct children in logical order, then `frame` and `settle`. Repeat with `virtualIndices` after scrolling, resizing, or when geometry or the requested indices change. A successful `settle` reports whether positions or the requested range changed. Tree scrolls (including AccessKit reveal requests) move mounted rows immediately. Call `settle` to update the index before reconciling new rows. AccessKit reports the logical count and one-based row positions. A missing result means the port needs a valid binding and frame. Focus, active descendant and browse cursor can retain three separate rows outside the visible range. Set the last two through `setVirtualTargets`. Move focus before deleting its row, or detach the controller with `clearList`.

With `Roots`, the tree owns the controller, as in ui-protocol. Send `SetVirtualList(port, count, options)` to create or reconfigure it and `ClearVirtualList(port)` to drop it. Bind mounted rows with `Roots.bindList`, since a mutation carries no slices. `frameRoot` sets the viewport, measures, settles and lays out again until rows rest, and bumps the root revision when the list moves. Read `virtualRange` and `virtualIndices` to know which rows to mount next. A single `Tree` rejects `SetVirtualList` with `BadVirtualList`.

`Roots` also keeps live svgs for icon nodes, as ui-protocol does. `SvgInsert`, `SvgRemove` and `SvgAttribute` edit the elements of an icon's svg, element 0 being the `svg` root. The first insert makes the icon live, and removing element 0 or destroying the node ends it. Read it with `liveSvg`, and use `liveSvgMut` for `frame` and drawing, with `svg_host` placing it. A single `Tree` answers `NeedsRoots`. To keep live svgs on a single `Tree`, keep a `silkui.live_svgs.LiveSvgs` beside it and send mutations through its `mutate` or `apply`. These hand the svg edits to it and pass everything else to the tree. Read the svgs with `get` and `getMut`, and call `prune` after destroying nodes directly on the tree. `Roots` uses the same type, which `liveSvgs` returns.

`LiveSvg.frameAt(width, height, cssWidth, cssHeight, page, faces, time, assets)` renders like `frame` and also samples SMIL animations and CSS keyframes at `time` seconds. With a `svg.AssetStore`, the `href` of `image`, `feImage` and `use` elements resolves registered URLs such as `host://badge.svg`, as in the HostAssets modes of `gfx_svg`. Without a store these stay unresolved. `needsBakeDocument(time, epoch, assets)` tells whether `frameAt` would render again, as `SvgHost.needsBakeDocument` does. It is true after an edit, before the first frame, for a zero or different page epoch, for a new time when the last frame sampled animations, and for a new asset epoch when the last frame resolved assets. `LiveSvgs.needsBakeDocument` asks the same of every live svg in the tree, and `svg_host.prepareAt` places a node's svg with `frameAt`.

Canvas nodes work the same way. `SetCanvasSurface` shows a client GPU surface with its natural size, and `Roots.setCanvas` and `Roots.setCanvasPixels` replace the drawing with commands or straight RGBA8 pixels (a mutation carries no slices). The host paints and rasterizes the slot from `canvas` or `canvasMut`. A destroyed or recycled node loses its slot.

Image and icon resources live in `Roots` too (`silkui.resource_table`). `defineImage` decodes PNG or JPEG bytes, `defineDecodedImage` installs pixels, and `defineIcon` keeps SVG markup. `LoadImage` and `LoadIcon` queue a URL: the host takes it with `nextLoad`, fetches it with its own loader and answers with `supplyLoad` or `failLoad`, which queue load or error records on the nodes showing the resource. `ReleaseResource` empties those nodes. An image node takes the natural size of its decoded resource.

Rich inputs: `Roots.setRichText(id, value, marks, atoms)` makes an input rich, as `SetRichText` does, and `Format` and `InsertAtom` mutations edit it. While a rich input has focus, text input and editing keys go to its `RichEditor`; the runtime still queues the key records and keeps default actions for keys the editor leaves alone. Changes queue `Input` and `SelectionChange` records whose `detail` holds the typing marks; read the marks and atoms from `richEditor`, and lay it out with `rich_layout`. `DefineMark` and `DefineAtom` styling stays with the host's `rich_layout` styles.

Geometry subscriptions: `Roots.subscribeGeometry(ids)` replaces the subscribed set, as `SubscribeGeometry` does, and `geometrySnapshot(root, scratch, out)` reports each subscribed node of that root after its frame (bounds, and an input's revision and selection) with the root's focus and frame number.

Uniform lists seek without per-row storage. The first changed measurement builds a Fenwick tree. Prefix queries, seeking and updates then take logarithmic time. `measure` takes the box height excluding the gap. `remap` preserves measurements and the scroll anchor across count changes using common row IDs. Revisions and width changes discard measurements. The [benchmark](bench.silk) validates and times uniform and measured seeks over 65,536 rows.

## Editing

Keep an [Editor](edit.silk) for each editable input. Initialize it with `Editor.make(a)` and `reset` using the initial text. Pass it to `Tree.dispatchEdit` after dispatching a key, text, composition or clipboard event. This checks focus, disabled ancestors, key rules and default prevention. `Editor.text()` is the authoritative value while editing. The tree keeps the borrowed initial `Node.value` separate. Measure the editor's updated text and supply the new measurement to the tree. Before cutting, use `selected()` to copy the selection into host storage. All offsets are UTF-8 byte positions.

* Engine-owned edits include grapheme and word navigation, line and document edges, directional selection, grouped typing and deletion, 100 undo entries, redo, standard and Mac shortcuts, and multiline insertion. Typing at the end of an unrestricted field appends directly to the text buffer when no line breaks need normalization. Consecutive keystrokes share an undo snapshot. Undo and redo transfer buffers between history stacks.
* Filtered edits can constrain the Unicode scalar count, allowed set, ASCII case and ASCII whitespace. Keep the custom allowed set alive while the editor references it. App-owned edits return `BeforeInput` with `inputType()` for the host to handle.
* `preedit` and `display` compose text for the IME. Commit via `typeText` or cancel via `endComposition`. Programmatic `setValue` and `forceValue` updates wait for composition to finish. The latest one wins. Use `revision()` as the base for a conditional write. A stale base produces `Reconcile` and keeps the editor's current value.

For pointer and visual-line navigation, call `Paragraph.writeLines` with the editor's current revision, byte length, trailing line-break flag and the text origin within the input box. The [fixture painter](browser/scene.silk) does this in `prepareEditors` after `flow` and reuses the paragraph for paint. Refresh it whenever the font, width or value changes. Moving a box or scrolling its ancestors leaves the local coordinates intact.

The dispatcher captures a primary drag and extends selection by shaped cluster, word on double-click, or visual line on triple-click. Shift-click preserves the anchor. Multiline Up and Down retain the preferred horizontal position. Home and End follow the soft wraps, including a trailing empty row. Until the next layout after an edit, the editor ignores stale geometry and uses hard line breaks for Home and End. The fixture painter underlines preedit text and reports the IME candidate rectangle at the insertion point. A primary click in the same input commits the preedit. Moving focus to a different field cancels it. Single-line inputs scroll horizontally to reveal the caret and return to the start on blur. Tab selects the full contents of the next input.

For a blinking caret, call `Painter.advanceCaret` with a monotonic time in seconds when painting the editor. A positive `nextBlink()` gives the next redraw deadline. Edits and selection changes restart the half-second interval. The [editing checks](browser/editing_tests.silk) use a simulated clock and compare freshly built and edited frames pixel by pixel.

Run `silk --root . --backend=direct -O3 -o build/ui-edit-bench silkui/bench.silk && build/ui-edit-bench` from the repository root to measure 30,000 typing and caret movement cycles. The [benchmark](bench.silk) checks the revision count after each pass and reports the median of nine timed runs. Use `--backend=llvm` for the LLVM version.

## CSS and interaction states

Use `Tree.styleState(id, hoverTarget).names()` for each corresponding `css.Element.states` in a selector path. Hover and primary press include ancestors. Focus-visible follows keyboard interaction, and inputs always show it when focused. Start with a new or cleared `css.Cascade`, apply the host stylesheet to that path, then use `Tree.applyCss` to cascade `InlineStyles` for base, hover, active, focus and focus-visible in that order. CSS priorities still apply. The result uses [css.box](../css/box.silk) and invalidates layout. Repeat when relevant states change. The host supplies selector metadata, pointer hit targets and viewport metrics.

## Automatic styling

[Styled](styled.silk) resolves styles the way the original tree does inside its frame. Make one with `Styled.make(a)` per tree and give it the stylesheet text with `setSheet`. Hosts that receive sheets compiled with `css.CompiledSheet.compile`, such as the UI wire, pass the `encoded()` bytes to `adoptCompiledSheet(id, bytes)`, `replaceCompiledSheet(id, bytes)` and `removeSheet(id)`. Adopted sheets, keyframes included, apply after the `setSheet` text in adoption order, and replacing one keeps its place. Describe each element with `setTag`, `setId`, `setClasses`, `setAttribute`, `removeAttribute` and `setStyle` for inline declarations. The strings are copied. A recycled node ID starts without the previous node's identity.

Call `styled.frame(&mut tree, &mut runtime, scratch, width, height, hoverTarget, now)` in place of `Tree.frame`, with a monotonic time in seconds. It rebuilds the selector index and lets [restyle](restyle.silk) match again only the elements whose identity, interaction state, position or observed neighbours changed. Hover, press, focus and focus-visible come from the tree. Changed layout styles are published to the tree together with the node state the cascade controls (z-index, stacking isolation, overflow clipping and scrolling, touch-action, pointer-events, app-region, user-select and overflow-anchor), so unchanged elements keep their layout. When nothing changed since the last pass the restyle does no work. Run it before any other `Tree.frame` call so pending structural changes are still visible. `computed(id)` returns the last computed style and `last` reports how many elements were matched. Workspace grows automatically.

Transitions, `@starting-style` and `@keyframes` animations run inside the same frame. An element that names a transition or animation keeps its previous underlying style. A change starts transition tracks, and a newly shown element starts from its `@starting-style` values. Transition and animation samples go through a second matching pass, so inherited values reach descendants and layout properties such as width reach the tree. Transition and animation events are queued on the runtime. Keep requesting frames while `animating()` is true. Removing a transition or animation exposes the underlying value on the next frame.

`setAnchor(&mut tree, popup, anchor, options)` attaches a popup box to an anchor node like the original `SetAnchor` mutation. `anchors.Options` sets the gap, preferred height, end alignment and width matching. After layout the popup takes fixed viewport positioning below the anchor, or above it when there is more room there, clamped to the viewport. Its cascaded style still applies and it follows the anchor on scroll and resize. Parentage and event bubbling are unchanged. A cycle of popups or an anchor inside its own popup is rejected. `clearAnchor` restores the popup's own position. A destroyed or recycled popup drops its relationship.

CSS anchor positioning also works from the stylesheet. Elements whose computed style names an anchor (`anchor-name`) or uses one (`position-anchor`, `position-area`, or `anchor()` and `anchor-size()` in insets and sizes) keep a copy of those properties, and `styled.frame` places them after layout with [anchors](anchors.silk), including `position-try-fallbacks` flips. Other elements pay nothing. Call `styled.anchor` yourself when you lay out with `Tree.frame` instead of `styled.frame`.

For automatic shaping keep a [Shaping](styled_text.silk) beside the `Styled` driver and call `shaping.frame(&mut styled, &mut textSystem, &mut tree, &mut runtime, scratch, width, height, hoverTarget, now)` in place of `styled.frame`. Every text node is shaped with its parent's computed font family list, size, weight, style and line height. Inputs receive their font's line height. Labels are measured at their natural width, then only those narrower than it are reflowed. Unchanged text with an unchanged font is not shaped again. `paragraph(id)` returns the shaped paragraph for painting and hit testing. Font families resolve through `familyName`, which finds the declaration text in the stylesheet or inline styles.

Run `silk --root . --backend=llvm -O3 -o build/styled-bench silkui/styled_bench.silk && build/styled-bench` for the cost of an unchanged frame and of a class change with hover on 2,000 elements.

Stylesheets may use CSS nesting. `setSheet` flattens nested rules with [nesting](nesting.silk) the way the original style compiler does: `&` becomes `:is(parent)` (or the parent itself when it is one compound selector), a rule without `&` is a descendant of its parent, and nested `@media`, `@supports`, `@container`, `@layer` and `@scope` rules wrap the parent's declarations. Restyles look up rules through a hash of each rule's subject class, id, tag or attribute name and skip selector arms whose required ancestor names are absent from a Bloom filter of the element's ancestors.

[t3_bench](t3_bench.silk) runs the original restyle benchmark's page and inputs: T3 Code's New thread view (532 nodes) under its 620 KB Tailwind sheet. It reads the fixtures from a modules checkout: `silk --root . --backend=llvm -O3 -o build/t3-bench silkui/t3_bench.silk && build/t3-bench ../modules/silk-ui/modules/tree/tools/restyle-bench/fixtures/t3-page.tree ../modules/silk-ui/modules/tree/tools/restyle-bench/fixtures/t3.css`. On one cloud container (Dec 17) the original's `ui-restyle-bench` gives a 56 to 76 ms first frame, 28 to 36 ms of it style, 0.4 to 1.8 ms per input including layout and paint, and 45 ms to mount a second copy. Like the original, which compiles its sheet before the timed frame, this bench calls `Styled.compileSheets` first (that also analyses every selector). The port then gives a 38 ms first style, 0.50 ms (click), 0.69 ms (collapse), 0.6 ms (menu) and 1.3 ms (pointer) per input, and 30 ms to mount. It restyles as many elements as the original for click, collapse and menu (6, 2, 3) and fewer for the pointer (7 against 30). A `RUNS` argument of 0 stops after the first frame, for profiling it alone. Each case also checks the incremental result against a full restyle and reports the differences (zero today).

## Input and frames

The [runtime](runtime.silk) keeps input state and copies event payloads into a reusable byte buffer. Use one `Runtime.make(a)` per tree. A [host](host.silk) includes this runtime and translates the [window](../window/) package's events. [Host tests](host_tests.silk) show a complete headless input loop.

Use `EventQueue.make(a)` from the host module when a slow consumer needs [input coalescing](coalesce.silk). Call `try queue.next(&mut headlessPlatform)` or `try queue.native(&mut x11Platform)` in place of `nextEvent()`. Each poll reads up to 1,025 events when its buffer is empty. The queue keeps the latest mouse move, window move, resize and frame per window within a run. A resize supersedes earlier frame requests. Consecutive wheel deltas sum only for matching phases, modifiers, units and windows. Button presses and other events preserve ordering.

The headless adapter shows an edit menu on a secondary press. Pass a menu response through `editMenuEvent(event, windowId)` before dispatch to route a reserved action back to the window that opened the menu. Shaped editor lines supply the IME caret rectangle. The adapter uses the visible field bounds until shaped geometry is available. [Adapter tests](adapter_tests.silk) cover the inbox, composition, menu and queue sequences.

1. Make a `Host` with the allocator, window ID and initial logical size. Use `host.headless` with the tree, platform, borrowed event, layout scratch and a default-prevention decision. It handles frame requests, resize, clipboard exchange with plain text, HTML and PNG and the IME input rectangle. For another platform, `host.feed` accepts the same arguments except the platform. Check `turn.matched` before consuming a window event.
2. On `turn.frame`, the layout is ready to paint. `turn.redraw` asks the platform for another frame. `headless` schedules it automatically. Set `host.now` to a monotonic timestamp in seconds when feeding touches between frames. The timestamp defaults to the last frame time. Wheel deltas in points pass through and one line maps to 40 logical pixels. `turn.close` is set for an unprevented close request with no registered listener.
3. For manual dispatch, `host.translate` borrows key and text payloads from a window event. Call `Runtime.preview` on its result to inspect the primary cancelable record, run your handlers, then pass the same input and the prevention decision to `Runtime.dispatch`. The preview uses the same byte arena and adds no queued record. When processing `events()`, skip the record already handled if needed. Other events in the batch report the completed dispatch. Declarative prevent masks and key rules apply even without preview.
4. Read strings through `runtime.text(record.value)`, `runtime.text(record.key)` and the other span fields. The offsets survive append and buffer growth. They expire at `runtime.clear()`, which clears records and requests together. Service `hostRequests()` before clearing. A paste response must still refer to the same focused node generation. Check `record.generation` against the live node before delivering a queued record if IDs may have been reused.
5. The runtime manages an editor per encountered input. Configure it through `editorMut`, and inspect it through `editor`. Replacing the tree text invalidates the cached editor value. Call `pruneEditors` after deleting inputs to free their edit histories. The standalone `Editor` API also remains available.

`setOverflow` or `applyCss` enables clipping, scrolling and overscroll containment independently on each axis. Overflow clips descendants to the padding box. An absolutely positioned box escapes the clips of static ancestors below its containing block, and a fixed box escapes every clip above it. Scroll extents come from direct child border boxes. `scrollTo`, `reveal` and `Runtime.pan` move the published descendant bounds without a new layout pass. Wheel input and touch panning chain residual movement to ancestors. Touch IDs get distinct pointer IDs starting at 2. [Gesture checks](touch_tests.silk) cover taps, pan directions, multi-touch, prevention, flicks and trackpad pinch. A pinch emits a control-wheel record with a logarithmic delta and leaves the scroll position unchanged. The runtime honors CSS touch-action direction masks, cancels captured pointers when panning takes over, and estimates release speed from a rolling sample history. Use `Runtime.advance` once per frame while `animating()` is true. The fling integrates exponential decay over the actual frame interval. `Host.feed` handles this for frame events. Virtual lists retain their separate list controller.

### Clipboard decisions

For simple hosts, `Runtime.dispatch` handles a whole shortcut, menu command or plain text paste at once. Hosts with independent event handlers can use `beginClipboard(tree,input)` for a shortcut, menu command or plain text response. It returns false for unrelated input. For a rich paste response, call `beginPaste(tree,id,text,html,image)`. Read the plain text with `runtime.text(record.value)`, HTML with `runtime.pasteHtml(record)` and image bytes with `runtime.pasteImage(record)`. The runtime copies the data and inserts only plain text by default.

While `clipboardPending()` is true, process the queued records and host requests, then call `finishClipboard(tree,prevented)` with that step's decision. A step with no listener can continue with `false`. You can call `clear()` after reading a batch. The pending text survives clearing the records, so each step can decide separately. Drain the final records and requests after the loop.

Preventing a shortcut suppresses the command. Preventing a cut suppresses the clipboard write and deletion. Preventing its subsequent `BeforeInput` keeps the clipboard write and leaves the selection intact. A changed focus, deleted field, replaced value or new selection invalidates an outstanding edit decision. See [the clipboard checks](browser/editing_tests.silk). The [native adapter](clipboard_host.silk) supports plain text and HTML writes and reads plain text, valid UTF-8 HTML and PNG bytes. Only plain text enters the editor automatically. An image-only paste keeps the selection intact.

Call `Runtime.writeClipboardItem(text,html)` from a custom copy handler to enqueue an atomic write. Pass the resulting request to `uiHost.publish`. On Linux, keep one `uiHost.NativeClipboard` per X11 connection. Hosts with handlers call `begin` with a read request. Automatic hosts can call `serve` to dispatch local plain text immediately. Call `poll` while `pending()` is true. The window can keep processing input as the owner supplies data. A ready result starts the runtime's decision loop. Use `uiHost.acceptPaste` for automatic handling. Calling `cancel` discards the outstanding response. Keep polling until the reader is idle before reusing the connection.

The [host tests](clipboard_host_tests.silk) exercise two X11 clients, incremental transfers, cancellation, malformed HTML, a changed selection and an unresponsive owner. Run them on a disposable display from the repository root.

```sh
for backend in direct llvm; do
  silk build --target ui-host-tests --backend=$backend -O3 --cfg allocChecks --cfg clipboardX11
  xvfb-run -a .silk-cache/out/ui-host-tests
done
```

## Shaping and text layout

The optional [UI text module](TEXT.md) handles real font metrics, fallback, styled spans, bidirectional shaping, Unicode wrapping, justification and cluster geometry. Its [mask cache](text_mask.silk) prepares glyphs for the retained painter. Supply the resulting measurements and masks when updating the tree.

## Painting and accessibility

[paint.render](paint.silk) draws in paint order into a caller-owned premultiplied RGBA buffer. Pass a `Paint` slice indexed by node ID, the pixel dimensions, destination, straight RGBA backdrop and an optional damage rectangle. Input validation runs before any writes. Paints support backgrounds, per-side solid borders, circular corner radii, centered fill/contain/cover images and positioned monochrome masks. Image pixels are premultiplied. Supply straight colors for the background, border and mask foreground. `Paint.fromCss` reads solid colors, four border widths and colors, four radii and object-fit. The edge accessors use top, right, bottom, left order. Corner indices start at the top left and run clockwise. Each longhand can transition independently. For a Linux X11 window at unit scale, use `X11Platform.present` to display the resulting buffer.

[AccessTree](access.silk) builds an adapter-facing snapshot. Call `update` with the tree, runtime and scale after a successful frame. The first update publishes the exposed subtree, and later calls report `changed()` and `removed()` IDs alongside the current focus. Strings are snapshot-owned through the next successful update. Behavior fields supply label, description, checked, selected, expanded, required and live-region metadata. The last visible focus trap limits the accessible scope. Hidden and inert branches are omitted. `doAction` supports activation, focus, blur, reveal, selection and editing, and routes range adjustments through arrow keys.

`Behavior.setElement` derives the implicit role and heading level from an element name. Use `setRole` for an explicit override and `setLive(.Off)` to silence an implicit status, log or alert. For ARIA references pass an ID-indexed table to `updateWithRelations`. Initialize each used entry with `Relations.make(&tree, id)`. A relation may hold typed node IDs or whitespace-separated literal element IDs. Literal IDs resolve in document order on each update, including after a rename, move or removal.

[The AccessKit bridge](access_bridge.silk) passes a snapshot to the independent [AccessKit](../accesskit/) and [screen reader](../screen_reader/) packages. Use `publish(allocator, &snapshot, title, full)` to build an owned update or `feed(allocator, &mut reader, &snapshot, title, full)` to deliver it directly. Set `full` for a new consumer and after any missed update. Subsequent deltas include parents whose exposed children changed. Use `dispatch` with the originating snapshot to validate node generations and apply reader requests. Each input and exposed text node has one run with UTF-8 character lengths. Document runs registered with `runtime.document` also supply cluster advances. The bridge converts byte offsets to character positions for both input and document selections. AccessKit bounds use CSS pixels and the window transform carries the display scale. Run `silk run --target ui-access-tests --backend=direct` and repeat with `--backend=llvm` for [the round trip](access_tests.silk).

[Runtime tests](runtime_tests.silk) cover capture transitions, selection replacement, scrolling, touch cancellation and fling, accessibility diffs, stale IDs, clipping and damaged-region rendering. Run `silk run --target ui-host-tests --backend=direct` and repeat with `--backend=llvm` to test the window package integration.

## Native transport and workers

Use a `std.sync.SyncAllocator` that outlives every handle, queued message and worker. [Transport](transport.silk) and [pools](pool.silk) adapt [ui-transport](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/transport).

* `Channel<T>.bounded(a, capacity)` preallocates a ring. `unbounded(a)` never fills and sends without a lock. Its `capacity()` is the largest `usize`. Clone senders for producers. The receiver can poll, wait, wait with a nanosecond timeout, or drain a batch into a vector. Close rejects further sends while allowing queued messages to drain. Dropping the last sender closes the channel. Failed sends return the unsent value.
* `Waiter` provides a parking token. Pass an `Arc<WakeHandle>` to `receiver.setWake` for empty-to-nonempty transitions and closure. Handles also support a function pointer with a token, or both mechanisms. `WakeSignal` coalesces pending state, optionally tracked by an `ExternalPendingCounter`. Close clears the contribution and suppresses future wakes. Callbacks execute outside channel locks.
* `RpcChannel<Req, Rep>.make(a)` gives a cloneable client and one server receiver. Use `send`, `callAsync` or blocking `call`. The client assigns a unique ID to each request. The server calls `env.reply(value)` once. Dropping an unanswered envelope resolves the caller with `RpcError.Closed`. Async replies provide polling, blocking waits and optional wake notification.
* `Pools.make(a)` creates separate engine, application and I/O pools. Or size a `WorkPool` explicitly. Submit through its shareable `handle()`. Allocate the closure using `Closure.alloc` and the pool allocator. Capture a clone of the task's `CancellationToken` for cooperative checkpoints. Queued work runs FIFO within a group, with round-robin scheduling between groups. Claim a job inline with `tryClaimAndRun`, or use `runOrWait`. `runParallel` distributes indices across the caller and helper tasks. Stopping abandons pending tasks and joins active workers.

[Transport tests](transport_tests.silk) adapt upstream checks with four producers, 2,000 bounded and 4,000 growable messages, 400 blocking RPC calls, dropped responses, eight producers against a blocking receiver, wake edges and replaced wake handles, RPC servers dropped mid-call, QoS isolation, fair grouping, cancellation, inline claims and 256 parallel indices. From the repository root, run `silk --root "$PWD" --cfg allocChecks --backend=direct -O3 -o build/check-ui silkui/tests.silk && build/check-ui`. Repeat with `--backend=llvm`. The allocation checks cover editing and the concurrent transport suite.

## Input routing

[The router](input_router.silk) routes window events against each window's last presented surface, as ui-tree-window's input router does. A press focuses its region and holds later moves and the release there, unless an explicit capture is set; a capture or press whose root left the surface falls back to the hit region with `retargeted` set. Touches, pinches and file drags hit by position. `Router.shortcuts` lists global shortcuts that a key down (outside IME) sends to their group before focus dispatch, with `shortcut` naming the match. `setDock` installs a host-owned region hit before the document regions. [Routing checks](routing_cases.silk) run in `ui-window-tests`.

## Remaining scope

The host bridges window events and renders to caller-provided buffers. Application window lifecycle, platform clipboard and IME adapters beyond X11, native accessibility publication and text-run geometry still require platform integration. The [JavaScript bridge](../ui_js/), [application tooling](../ui_js/app/), [browser fixtures](browser/) and [native demo](demo/) are separate integrations. Rounded clip shapes, pinch zoom, and full host mutation and event payload coverage remain open. The painter uses logical pixels at unit scale and nearest-neighbor image sampling. Word navigation uses Unicode segmentation with simplified classification of non-ASCII segments. The layout and CSS modules' limitations apply.

Growable channels take no lock, like upstream's native unbounded queue. Producers reserve a slot with one compare-and-swap and allocate once per 31 messages. Bounded channels keep a ring under a mutex, as upstream does, so that a full channel can block its producers. A wake signal's parent can be another signal's handle, so signals chain as upstream's do. Work pools separate queues and threads, without platform-specific priority settings or a WebAssembly fallback. Editing, dispatch, accessibility, painting and transport paths have correctness tests. Comparable upstream timing data is still needed for these paths.

See [UI tasks](TASKS.md) for the combined package, desktop and browser checks.

## Scroll snapping and smooth requests

[ScrollMotion](scroll.silk) is part of each runtime. After calling
`tree.applyCss`, pass the same cascade and metrics to
`runtime.scrolling.applyCss` for snap containers and their snap areas.
Alternatively supply computed values with `configure`. Use `runtime.advance`
after layout with the current time in seconds, and continue while
`runtime.animating()` is true. Mandatory snap positions are recomputed
after layout. User gestures honor `scroll-snap-stop: always`. A slowing
wheel stream can aim early, while ordinary wheel steps wait 120 ms.

`runtime.scrolling.request` returns the request ID for a script scroll.
The latest request per port can be queried with `result`. Auto uses the
cascaded `scroll-behavior`. Wheel input interrupts pending smooth motion.
Offsets and hit testing update without relayout. Scroll snapping uses the
tree's current box geometry and horizontal writing for logical snap axes.
Virtual lists retain their separate index-based controller.

[CSSOM View](cssom_view.silk) exposes client and scroll extents and
unscrolled layout offsets relative to the nearest positioned ancestor.
Call `scrollIntoView` or `scrollIntoViewIfNeeded` with the same motion
controller to align nested scrollports. Both accept physical scroll
padding and margins, writing mode, direction and nearest-container
selection. Request IDs are returned innermost first. For smooth motion,
the outer alignment uses each inner port's final snapped destination.

[Layout observers](observers.silk) operate on a live tree or cached
geometry. Register ascending thresholds after configuring an intersection
observer. For resize registrations, kinds 1, 2 and 3 select content,
border and device-pixel content sizes. Call `update` after layout or when
`pending` is true. It appends only changed entries to a reusable buffer.
The [script adapter](../ui_js/observations.silk) shows how to project
visual bounds independently of resize measurements.

Scroll anchoring runs on layout updates, using the first eligible child
visible in the scrollport before relayout. Explicit scroll requests take
priority. Set `overflow-anchor: none` to opt a subtree out.

`silkui.text_range` converts between DOM offsets in UTF-16 code units
and the paragraph API's UTF-8 byte offsets. A position inside a surrogate
pair maps to the beginning of that character. For `caretPositionFromPoint`,
pass the current paragraph for the text node returned by `elementFromPoint`.
`rangeClientRects` returns the number of rectangles required for a range
in a single text node, even when the supplied buffer is smaller.

## Cancelable defaults

Use `Runtime.begin` to queue a primary press, wheel or key event before
focus, scrolling or keyboard activation. Hand the records to listeners
and call `Runtime.finish` with the returned token and prevention decision.
Keep the key and code strings alive through finish. The token can be
used once. Starting another begin supersedes it. Destroying the target
or moving keyboard focus during the handler cancels the pending action.
Other inputs dispatch immediately.

A primary press implicitly captures movement and release. A plain click
goes to the nearest common ancestor of the press and release targets.
`Runtime.capture` establishes explicit capture, which also redirects the
click and reports capture changes. Pass `NONE` to release capture.

## Document selection

For non-input text use `runtime.document`. Call `beginLayout()` and then
`add(&tree, id, breaks)` for each text node in reading order. Pass the
returned lines to `Paragraph.writeLines`, using the node's `valueVersion`
as the revision, and coordinates local to the node. Set `breaks` to the
number of newlines after a run when copying across its boundary. Refresh
the runs after reshaping or changing their order. Scrolling reuses them.

Selection endpoints are text node IDs and UTF-8 byte offsets. Paragraph
and document end positions use the end of the last text run. The controller
tracks trailing line breaks separately for copy. It handles drag, Shift
selection, word and paragraph clicks, keyboard extension and copying to a
host request. Set `document.mac` to move the nearer endpoint on Shift-click.

## Checked handles for direct clients

`silkui.direct.Builder` assigns increasing IDs starting at 1 and skips live
protocol slots. Keep one builder per tree. A `NodeId` checks its generation
on every operation, even if a remote client reuses a destroyed ID. The
optional `Details` table associates test IDs and state styles with handles.
Call `resolve` after style or state changes. It exposes the inline display
flag and opacity for the caller's text and paint code.

`direct.apply` reports a zero-based mutation index and leaves preceding
successful operations in place. `direct.event` turns a runtime record
into a tagged event. Its strings borrow the runtime until `clear`.

Use `document.setOrder(&tree, .Visual)` after layout for horizontal reading
order by row and column. `.Tree` restores DOM order. Use
`silkui.paint.renderSelection` to paint a highlight under the glyph masks.
Drags outside a vertical scrollport request frames through
`runtime.animating()` and scroll on `runtime.advance`.

## Editing text in the tree

Call `behavior.setEditable("true")` or use `"plaintext-only"` and give the
host a `tabIndex` of zero. Register its runs with `runtime.document` as for
selection. Apply the requested edits from `BeforeInput` in the application
and refresh the runs after layout. The runtime keeps the tree unchanged
until the application accepts an edit. Use `renderSelection` for the
caret and selection, and `runtime.document.caret` for the text input rectangle.

Use `runtime.hosts.setHost` with a view ID, revision and move counter to
manage an editable document asynchronously. Mark stable paragraph keys
with `hosts.scope` and inline object byte counts with `hosts.weight`.
`runtime.hostSnapshot(event)` returns the view, revision, move count and
scope-relative UTF-8 endpoints captured when the event was queued.
Consume these values before clearing the queue. Feed selection updates
back through `hosts.selectText` with the original move count. A stale
response cannot overwrite a more recent click or a composition.

Managed hosts forward claimed keydowns through the existing key rules.
Use `runtime.chord(event)` for the normalized chord. Clipboard listeners
receive copy and paste records. Cut uses a single `BeforeInput` event
with the selected text and the operation `deleteByCut`.

For an empty paragraph, use `hosts.emptyScope` to reserve a line and
register its caret stop. A popup positioned absolutely or fixed can follow
the caret using `hosts.setCaretAnchor`. Call `runtime.advance` after layout
so popup placement includes the current scroll offset.

During composition, shape the text from `document.preedit` when present.
Write the result to `document.compositionLines()` with the node's value
version, then draw the shaped masks with `renderSelection`. The caret and
underlines use those clusters. The original run remains available for
navigation and resumes display when composition ends.

## Scrollbars and wheel input

The runtime handles native scrollbar thumb drags on both axes. Paint a
port with `runtime.bars.paint` over its scrolled contents. For authored
parts call `silkui.scrollbar.resolve` with the compiled sheet, element path,
media and container conditions, and inherited scrollbar colors. Install
the result with `runtime.bars.set`. Refresh it when those inputs change.
Installing `silkui.scrollbar.native()` discards the override.

While the wheel scrolls, each wheel record targets the row now under the
pointer. Hover follows after 100 ms of inactivity. Keep advancing frames
while `runtime.animating()` is true. Use `runtime.scrolling.reveal` after
`runtime.scrolling.applyCss` to include scroll margins.

For long vertical lists, keep a `silkui.replay.ScrollScene` per scrollport
and use `scene.render` after layout. It caches the paint order with one
viewport of extra content on either side. The current frame supplies
styles and masks. Increment the revision on paint-only changes. Call
`invalidate` before assigning the scene to another tree. Nested clips and
stacking order are preserved. Independently positioned descendants stay
in the list because they can move without scrolling the parent.

## Element selectors

Create a `silkui.selectors.Identity` per element with `Identity.make`.
The generation check stops reused slots from inheriting stale IDs or
attributes. Pass the identities, tree and current hover target to
`selectors.build` with reusable link, element, attribute and byte buffers.
It returns an index for this matching pass, or `None` if storage is short.
Use `index.path` with compiled sheets or `index.matchesSelector` directly.
`index.changed` compares local selector inputs against the previous pass
using the same link storage. A relational selector can still change
because of an ancestor, sibling or descendant.

Use `silkui.aria.Numbers` for typed ranges or independently supplied
numeric ARIA strings. `reflect` writes selector attributes into caller
storage. Assign that slice to the identity and keep both buffers alive
through matching. `publish` applies the numeric range and list position
to the corresponding `Relations` entry for accessibility. Invalid strings
remain selectable but expose no numeric value. Omitted bounds default
to 0 and 100 without adding selector attributes. Explicit roles, radio
groups, progress bars and range states participate in selector matching.

## Compiled sheets

Use `silkui.sheets.Sheets.make` with reusable slot storage. A sheet ID
belongs to one root. Keep the encoded stylesheet bytes alive and immutable
until replacement, removal or root closure. Invalid replacements preserve
the installed sheet and revision. Use `serve` to install application
assets before the first frame and `close` to release one root's slots.

Apply host preferences to the current media, then call `sheets.cascade`
for each element path in parent-first order. Pass inline declarations
in `Inputs`. Use `sheets.collect` to retain inherited variables while
processing that element's descendants. Supply fresh or reused storage for
each depth. Project the cascade using `silkui.computed.resolve` with the
computed parent, or `computed.initial()` for a root. Set the parent's
`xHeight` from the measured font when available. It defaults to half an em.
Use the normal computed parent for a starting-style pass as well.

After the matching pass, call `computed.publish` to update layout only
where computed geometry or layout properties changed. Use the resulting
paint and transform values when building the scene.

## Observe layout

Keep one [`Observers`](observers.silk) instance per host. For intersection
observers, call `configure` with the observer ID, root ID (zero for the
viewport), root margin and scroll margin. Append the sorted thresholds with
`threshold`. Each margin uses top, right, bottom and left order. Its percent
bit mask uses bits 1, 2, 4 and 8 for those sides respectively.

Call `observe` for each target with kind 0 for intersection, 1 for content
size, 2 for border size or 3 for device-pixel content size. After layout,
pass `.Live(&tree)`, viewport, device scale and a reusable vector to
`update`. It appends only changes, preserving registration order. For a
host with a projected scene use `.Cached(boxes)`, indexed by node ID.
`Geometry.capture` provides untransformed sizes. Update `bounds` and
`padding` for visual transforms and set `vertical` for vertical writing.

Each result starts with kind, observer ID and target ID. An intersection
record contains 17 numbers, including a flag, ratio and three rectangles
(target, intersection and root). A resize record contains 13 numbers,
including the content rectangle and three inline/block size pairs (border,
content and device-pixel content). Use `unobserve(id, target)` to retire a
target, or `unobserve(id, 0)` to disconnect.

## Transitions

Compile the resolved declarations with `silkui.transitions.compile`.
Supply the computed parent rules for explicit inheritance and caller-owned
rule storage. Rules borrow names from the cascade. Keep one
`silkui.motion.State` per element that uses transitions. Call `change`
when styles change with the old and new styles before interpolation, the
starting style and the new rule list. Pass the new style twice if there
is no starting style.

Use seconds on a monotonic clock. For each frame, initialize a copy of
the new style and pass it to `sample`, then use that copy for child
inheritance and `computed.publish`. Schedule another frame while
`waiting` is true. Runtime events carry the property name in
`runtime.text(record.value)`. The currently supported properties are
listed in `silkui.fields.NAMES`. Border colors, widths and corner radii
each have independent longhand tracks. Use `allow-discrete` in the
transition shorthand or in `transition-behavior` to transition display.
A box changing to `display: none` remains in layout until the last sample.
If either visibility endpoint is visible, intermediate samples are visible.
Hidden boxes keep their geometry and can contain explicitly visible
children. Hit testing, painting, focus and accessibility honor that override.
See the [discrete transition checks](discrete_tests.silk).

A single [box shadow](box_shadow.silk) can animate offsets, blur, spread
and color. To animate from or to `none`, set only the other endpoint.
The absent shadow has zero offsets, blur, spread and opacity. Changing
between an inset shadow and an outer shadow requires `allow-discrete`.
An outer shadow can extend beyond the box, so damage from moving or
removing one must include its previous and new `shadow.reach(box)`.
The retained [snapshot painter](snapshot.silk) tracks extended draws
and includes their overflow automatically.

## Keyframe animations

Use `silkui.keyframes.index` with one `css.SheetProgram` and storage for
each sheet in the root. Rebuild on sheet revisions. On media changes,
call `update` on those programs and look up the winning definition again
with `keyframes.find`. Rule names compare as CSS identifiers, including
escapes, and remain case sensitive.

Compile animation lists with `silkui.animations.compile` and keep their
source declarations alive. Resolve the matching frames in each element's
variable scope with `keyframes.resolve`. Reuse the resulting points until
the selected rules, variables, metrics or underlying styles change.
Keep a `silkui.playback.Playback` per animation list entry and pass
the current underlying style to `sample` in list order each frame.
A replacement using the same name preserves the timeline. Call `cancel`
when removing a list entry. Keep the name and timing values from the new
sheet live before releasing replaced declarations.

## Transform tracks

For independent 3D transforms, set `motion.State.externalTransforms` at
construction to move translation into the same group as rotation and scale.
Use [`transform_motion.Value.parse`](transform_motion.silk) with a longhand ID
from [`motion_properties`](motion_properties.silk), the resolved CSS token
string, element metrics and current border box. Keep one
`transform_motion.Transition` per moving property. Call `change` with
the old and new values and the same rule list used by `motion.State`.

Build a base `Pose` with `Pose.fromCss` whenever the style or geometry
changes. Each frame, copy that pose and pass the copy to each active
transition's `sample`. For keyframes, call `transform_motion.resolve` on
style changes and use `transform_motion.sample` with `Playback.phase`.
Apply the resulting value to the pose with `pose.apply`. Assign
`pose.local(box)` to the node's `Scene.syncLocals` entry. It carries both
the element's matrix and its perspective for descendants.

The [tests](transform_motion_tests.silk) cover transform order, percentage
translation after resizing, 3D origins, delayed starts, reversal, variable
timing and invalidation on removal. Each animated list accepts six operations.

## Motion paths

Call [`Path.prepare`](motion_paths.silk) after layout. Keep the path while
the CSS geometry and reference boxes stay unchanged. Sample an animated
`Computed` style as above, then pass `style.offsetDistance` and
`&style.offset` to `path.boundsAt` or `path.localAt`. Rotation, anchor and
position tracks keep percentages until the sample can use the layout
rectangles. Changing the start of a ray also updates its percentage basis.
An explicit `at` inside `ray()` pins that origin.

For retained rendering, set an entry in an array of
[`transform_scene.Local`](transform_scene.silk) at the moving node's ID to
`{.active=true,.matrix=path.localAt(style.offsetDistance, &style.offset)}`. Pass the array
as the last argument to `Scene.syncLocals`. The sampled local matrix affects
descendants, hit tests and paint for that frame. Clearing `active` or calling
`Scene.sync` restores the cached stylesheet transform.

## Filter chains

For a `backdrop-filter` transition between `none` and `blur(...)` or two
blur radii, pass the sampled `Computed.backdropBlur` to
[`Group.drawBackdropBlur`](effects.silk). It reads the already painted scene,
blurs it, and composites the card through its rounded clip. The scalar track reads the first blur in a compound filter list.
For a sampled backdrop chain, call `Group.applyBackdrop` before finishing the group.
See the [pixel comparison](decoration_tests.silk) for an intermediate frame.

For compound filters, set `motion.State.externalFilter` at construction
and keep a separate `silkui.filters.Transition` on affected elements.
Parse the resolved filter with `Chain.parse`. Supply the previous and
new chains to `change` and sample with the same clock as the rest of the
style. Pass an empty rule list when hiding the element. For an animation,
resolve the filter points with `filters.resolve` and sample with the
phase returned from `Playback.phase`. A missing phase shows the
underlying chain.

`Chain.paint` applies the sampled functions to a premultiplied RGBA
surface. It requires one scratch line for blur and a temporary surface
for drop shadows. As in the original UI motion code, interpolation
supports up to six functions. URL references are discrete and need a
host renderer for the referenced filter.

## Composited moves, inspector reads and caret updates

Enable `silkui.compositor.movement` for renderers supporting translated
groups. When it returns a descriptor, call `open` before submitting that
subtree, then call `scene.popLayer()`. Use `scene.setScroll` with
`move.position(secondsSinceStart)` to reposition a finished scene.
Keep scroll IDs below 0x80000000, which marks a translated group.

Use `silkui.style_access.compile` for inspector overrides. Apply them
to the frame's computed style after sampling motion. Clearing them then
reveals the underlying timeline. `style_access.write` serializes a
computed property. Requests for used width and height flush layout.

The optional `direct.FrameCache` tracks layout, focus, caret visibility
and an application paint revision. Advance that revision for all other
paint changes. Reuse an existing scene while `reuse` returns true.
`direct.frame` schedules focused input wakeups at the next half-second
boundary even if other frames occur in between.

## Incremental styling

For flat element rules, index the active `css.SheetProgram` tables with
`silkui.restyle.prepare`. Rebuild on stylesheet and condition changes.
Use the normal `sheets.cascade` path for nested rules, scoped selectors,
pseudo-elements or an unavailable plan.

Keep a `restyle.Record` and a computed style per addressable node slot.
Use one `silkui.variables.Scopes` store per tree. Build the selector
index and call `restyle.update` with that index and caller-owned work
buffers. The resolver tracks generation, relevant attributes, element
positions, inherited fields and selector observations. It updates only
the styles reached by a change. Nodes without custom declarations can
reuse their parent's variable scope. Use `force=true` when the plan,
palette, registrations or viewport metrics change, and after increasing
workspace to retry an incomplete update. Wait for `complete` before
publishing styles to the tree.

During a pass, equal elements may reuse an earlier match and computed
style. The resolver tracks the relevant sibling window and index period,
keeps leading and trailing positions separate, and rebinds dynamic
watches to the borrowing path. Descendant queries and filtered indexes
resolve individually. `Status.reused` counts borrowed results among the
`styled` nodes. A nonzero `Record.styleClass` describes a sharing group.
`Record.twin` names the source at the last resolution, or `NONE` for a
fresh match.

For repeated lists use `silkui.style_pool.Storage.pool` with a reference
per node and a smaller buffer of computed values, then call
`restyle.updateStored`. Read results with `get`. Release a destroyed node
with `release` and reset its record before reuse. An exhausted pool
reports an incomplete update. In that case supply more storage and
force a full update before publishing.

## Generated boxes

Run `silkui.generated.collect` after resolving the ordinary elements.
It resolves `::before` and `::after` against the public selector index,
with separate cascades for each side. Pass the returned slices of boxes
and UTF-8 bytes to `generated.View.make`. Supply a separate node array
with room for the original slots, each generated box and one additional
text slot for each scrollable generated box. The original tree retains
its public IDs and child order.

Use `view.visual` for layout, painting and accessibility. For scrollable
generated text call `view.measure` with the shaped dimensions before
layout. Call `view.paints` to append generated paints to the public
ones. Use `view.hit`, or `view.target` on a private accessibility ID,
to find the public event target. If a wheel event reaches its default
action, let `view.wheel` try the inner scrollport before chaining the
scroll outward. `view.rangeClientRects` uses public child offsets. Text
content supports strings, CSS escapes and `attr()` with string fallbacks.
Counter functions still need a list counter provider.

## Motion during incremental updates

Pass the sampled field overrides for each animated node through
`restyle.Environment.frame`. An unchanged selector match can update
its sampled fields directly. Children then see the sampled inherited
values. Removing a field from the samples restores its underlying CSS
value. Leave the frame slice empty on static trees.

For a generated timeline use the public origin ID and set
`motion.State.pseudo` or `playback.Playback.pseudo` to `Before` or
`After`. The runtime reports that target on motion records. Cancel
each timeline before dropping its generated box so a replacement starts
with fresh clocks.

## GPU canvas exchange

[canvas_gpu](canvas_gpu.silk) supports a pair of separately owned WebGPU
devices. Open both with `openDevice` to request shared image and fence
features when the platform supports them. Keep both devices on their host
thread and save a resource mark for each before creating canvases.

For BGRA use `SharedCanvas.make` to try a three-image IOSurface chain.
Draw into the frame returned by `drawing()` and submit before calling
`present(producer, consumer)`. The consumer samples the most recent frame
returned by `acquire(producer, consumer)` until another frame replaces it.
Both directions import GPU fences. Superseded frames are reclaimed and
per-frame fence references are released after transfer. Call `close` before
resetting the device stacks. Recreate the chain to resize it.

When sharing is unavailable, create a `Canvas` on each device. Call
`Presenter.present()` on submission, then `transfer` once per display tick
with a scratch slice of four bytes per pixel. This coalesces pending frames.
Both paths retain alpha by default. Set `opaque` to force full coverage.
The shared path then uses a color-preserving alpha-only render pass.

The [tests](gpu_canvas_cases.silk) check RGBA and BGRA readback, alpha
preservation and forcing, and coalescing on software Vulkan. The shared
path includes a ten-frame Metal test that checks both rows and resource
stack sizes. It was cross-compiled for macOS arm64, pending a Metal host
for execution.

## Retained scenes

[`ScenePainter`](scene_paint.silk) paints a tree styled by `Styled` and shaped by `Shaping` into a retained `graphics.Scene`, as ui-tree's `paint.silk` does. Boxes become quads with their radii, borders, outline and box shadow. Text nodes become glyph sprites from the shaped paragraphs, with masks packed into one 1024 by 1024 alpha atlas (texture 0, coverage in the low byte). An element with opacity below one, a transform, a `filter` list or `backdrop-filter` blur opens a layer around its stacking context: isolated, transformed or with layer effects. Text decoration lines draw as underline primitives per line, placed as `silkui.decoration.draw` places them. `paintWith` also takes the roots, and draws image nodes from their decoded resources into a second atlas (texture 1, 2048 pixels square, premultiplied `0xRRGGBBAA`), with `object-fit` fill, contain or cover, centered and clipped to the box. Every scroll container opens a scroll group linked to its node, and its content is painted unscrolled. Clips follow `Tree.clipToAncestors`.

After `paint`, `ports` lists each scroll container with its viewport in window coordinates and the scroll position it was painted at. A compositor scrolls a container by calling `scene.setScroll` with a new position and drawing the same scene again. [The test](scene_paint_tests.silk) checks that this draws exactly what a tree scroll and full repaint draw. Text shadows paint as glyph copies, blurred ones in a blur layer. Overlay scrollbar thumbs paint after the container's content, each in a scroll group linked to the container at 1/ratio of its rate, so a scene-only scroll moves the thumb too; `paintAll` takes a runtime's `bars` for styled scrollbar parts, otherwise thumbs take the native look. The top `background-image` layer, when it is a gradient, paints as one gradient quad between the background color and the border: `Computed.background` holds its kind, angle, center, radii and up to 12 stops (hints and other interpolation spaces are sampled), resolved against the box's fixed size or a 100px square. `setKineticGlyphs` takes per-glyph offsets as `paint.silk` applies them: the glyphs of one cluster (a byte offset in a text node) move and fade at paint time without layout or shaping, which motion hosts drive from caption tracks. `rotate`, `scale` and `transform` resolve into `Computed.transform` (up to four 2D affine steps with their percentage translation, and `transform-origin`), and the painter opens a transform layer with `translate` times that matrix about the origin of the laid-out box. 3D steps keep their 2D part. `filter` lists resolve into `Computed.filter` (the [`filter_chain`](filter_chain.silk) `Chain`, up to six functions), and the painter groups them into effect layers as `paint_effects.filterGroups` does: consecutive functions share a layer while they come in the scene's order (blur, color matrix, drop shadow), and the outer layer also carries `backdrop-filter` blur. `url()` filters are skipped. `paintSelected` also takes a `Selection` (the runtime's `Document`, the selection color and optional `::selection` highlights per node id) and paints what `renderHighlights` paints: selection pieces as quads under the text, selected glyphs in the highlight's foreground through disjoint clip masks, the focused editing host's caret in `caret-color`, and the composition underline. `setScale(s)` paints at `s` device pixels per CSS pixel (devicePixelRatio), as paint.silk's `device()` does: primitives, layers, effects, transforms and scroll positions reach the scene in device pixels, and the mask cache (`MaskCache.setScale`) rasterizes glyphs at that scale instead of magnifying them. Viewports, ports and kinetic offsets stay in CSS pixels; the window host scales wheel deltas by `painter.scale` for its fast scroll. `paintReplaying(..., previous)` hashes each subtree's paint inputs (tree links, bounds, layout style, computed style, text versions, the offset and clip it paints under) and copies a subtree that paints contiguously in stack order and hashes as before from `previous` with `Scene.replay`, as paint.silk's PaintCache does; caches inside a replayed subtree move with it. `previous` must be the scene this painter filled last. Subtrees with a scroll container or kinetic glyphs, frames with a selection and frames after an atlas restart repaint; `replayed`, `replayedOps` and `repainted` count the outcome.

`clip-path` resolves into `Computed.clip` ([`clip_shape`](clip_shape.silk)): the substituted value with the font and viewport metrics of the element, or only its hash when it is longer than 240 bytes, in which case the painter finds the text again with `Styled.declarationText`. The painter fills a mask layer of the node's layer, as `paint_effects.paintMask` does: basic shapes (`inset`, `xywh`, `rect`, `circle`, `ellipse`, `polygon`, `path`) go through the shared [`clip_paths`](clip_paths.silk) geometry and the graphics `PathCache`, against the reference box the value names (`border-box` by default, `fill-box`, `stroke-box` and `view-box` as border box); a box alone clips to that box with the border radii moved to it, and `url()` clips to the rounded border box as upstream does. The top `mask-image` layer, when it is a gradient, resolves into `Computed.maskImage` as `background` does and paints over the border box in the same mask layer; with a `clip-path` too, the image goes in a layer the clip shape masks, so both multiply as in `paint_effects.paintMaskOf`. `mask-border` is not painted yet. A `url()` top layer of `background-image` or `mask-image` resolves into `Computed.backgroundUrl` or `maskUrl` ([`image_layer`](image_layer.silk)) with its size (`auto`, `cover`, `contain`, lengths), position and repeat (`repeat`, `no-repeat`, `repeat-x`, `repeat-y`, `round`, `space`). Stylesheet images are resources numbered from `CSS_IMAGE_BASE`, one per URL, as upstream `resources.cssImage` does: a paint that meets a URL roots never asked for lists it in `wantedUrl`, the window host passes those to `Roots.requestCssImage`, the host's loader serves them through `nextLoad`, and a defined image makes every root paint again. Background images tile from the padding box under the border; mask images cover the border box, and one that has not loaded masks everything. Subtrees with url() layers always repaint instead of replaying.

### Render thread

[`RenderThread`](render_thread.silk) draws and presents retained scenes off the UI thread, after ui-tree window's `render_thread.silk`. The UI thread paints as before and hands each frame over with `submit(window, width, height, scene, painter, fastSeq)`, which copies the scene and the atlas pixels it samples into a one-slot mailbox per window. The newest frame wins: a frame the thread has not taken yet is replaced and counted in `stats().replaced`. The thread rasterizes with `graphics.scene_cpu` and calls the presenter it was started with, on its own thread, with a `Presented` window, size and pixels.

It also scrolls as a compositor: `scroll(window, position)` draws the window's last frame again at the newer offset without a frame from the UI thread. `takeScrolled` hands the drawn offsets back with the newest sequence number; once the tree holds them, the next `submit` passes that number as `fastSeq` and the thread drops its copies. Offsets newer than a frame stay applied over it, so a frame painted before the tree learned a scroll does not jump back. `flush` waits until everything submitted has been drawn and `stop` joins the thread. [The test](render_thread_tests.silk) covers the scroll hand-back, frames that do and do not hold an offset, other windows and twenty frames in a row.

`WindowHost.offload(rt.mailbox.clone())` puts a host on a render thread: retained-scene frames go to the mailbox instead of being drawn and presented on the UI thread, and wheel fast scrolls become `scroll` calls. The wheel still reaches the tree, so the next frame passes the newest offset as `fastSeq`. Clients that paint pixels still present on the UI thread. `stats.handed` counts what went over.

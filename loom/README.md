# Loom for Silk

[Source package mappings and test groups](PORTS.md)

Use [Loom's static web backend](mod.silk) to generate HTML pages or fragments from ordinary Silk view functions. A generated page works with browser-native navigation, disclosure widgets, and form controls. The renderer runs on the build machine, with no browser script or Wasm runtime required.

For a stateful application, [loom.runtime](runtime.silk) runs a typed model and message loop. [loom.dispatch](dispatch.silk) connects it to event paths supplied by a host. Opt into [DOM hydration](#dom-hydration) for browser adoption of a server-rendered view.

See [Building agent-friendly controls](AGENT_GUIDE.md) to expose HTML forms, async pickers and reorderable lists to an agent. The [retained guide](experiments/retained/) covers typed actions against a Silk model and nested Parts. The [comparison](experiments/agent/RESULTS.md) includes the UI SDK trials and raw traces.

From the checkout root, run the [example](example.silk) and [tests](tests.silk) with Silk on PATH.

```sh
silk task example > example.html
silk task check loom both
silk task bench loom both
```

The [SilkUI guide apps](guide/README.md) include Album, Pad, Dice, Search,
Swatches, Hello, Board, Focus, Stopwatch and the bare tree examples.
The [guide generator](guide/README.md#live-chapters-and-static-guide) builds the original 34 routes, browser demos and 18 screenshots. Selected
apps also run in native X11 windows or as a display-free PNG snapshot.

## Running a Silk guest in the browser

Use [loom.browser](browser.silk) to drive existing HTML from a freestanding Wasm guest. Serve [loom-browser.mjs](wasm/web/loom-browser.mjs) beside your page and load it with `<script type="module" src="./loom-browser.mjs" data-wasm="./app.wasm"></script>`. The guest exports memory, `loom_start` for setup and `loom_event` for input. Read `browser.event()` once per dispatch. Copy any strings you need to keep before the next event reuses the read buffer. Return a nonzero value to prevent the default action and, for pointer presses, capture the pointer.

The host loads `./agent.mjs` only when the guest publishes an agent. For guests with WebGPU imports, also serve [host.mjs](../gpu/browser/host.mjs) and [generated_schema.mjs](../gpu/browser/generated_schema.mjs) under `./gpu/browser/` relative to `loom-browser.mjs`.

To run the [browser fixture](browser_fixture.silk) from the repository root, use Silk `13593-b908ed68f255` with its matching standard library on PATH. The fixture uses `std.mem.wasm`, which is newer than the native CI compiler. The test needs Node, `playwright-core` and Chromium; set `CHROMIUM` to your browser executable if needed. It serves all requests from local files.

```sh
mkdir -p build/loom
silk --root . --target wasm32-unknown-unknown --backend=direct -O3 \
  --cfg wasmHostImports loom/browser_fixture.silk -o build/loom/browser.wasm
LOOM_BROWSER_WASM=build/loom/browser.wasm node --test loom/wasm/web/loom-browser.test.mjs
```

Repeat with `--cfg browserFixtureGpu` added to the compiler flags to exercise optional WebGPU loading.

## Building a view

```silk
import loom { Html }
import loom.components as ui
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn view(h: &mut Html, name: str) {
  h.open("main")
  h.className("loom-container")
  h.heading(1, "title", name)
  ui.card(h)
  ui.paragraph(h, "Build once and serve the HTML.")
  h.link("#title", "Back to top")
  h.close()
  h.close()
}

fn main() -> i32 {
  var system = SystemAllocator.new()
  var h = Html.make(AllocRef.from(&mut system))
  h.useTheme()
  h.beginPage("First page", "A static Loom page", "")
  view(&mut h, "Silk & Loom")
  if (!h.finish()) return 1
  io.println(h.markup())
  return 0
}
```

Every `open`, `row`, `column`, and `box` takes one `close`, including void elements such as `img`. Set attributes and style immediately after opening a node. Writing text or opening a child seals the start tag. Leaf helpers close their own tags. The first failure sticks in `h.error()`, including allocation failures, invalid names, invalid URLs, and incomplete nesting. `finish()` checks the stack and ends the document. `markup()` borrows the document's UTF-8 bytes and stays empty until a successful finish. Keep the allocator alive through the lifetime of the document.

To render a fragment, omit `beginPage`. For a page, supply a title, an optional description and the href of a trusted CSS file, using empty strings to omit the latter two. `beginPageLang(lang, title, description, sheet)` overrides the default English language. Pages include a small reset and responsive row/column rules. Calling `useTheme()` beforehand adds the light and dark [component styles](theme.silk) in the CSS layer `loom`. Unlayered site styles take precedence. Set `h.setBase("/project")` before starting a document to prefix links and assets starting with a slash. Relative links, external addresses, and fragments stay unchanged.

| Purpose | Methods |
| --- | --- |
| Content | `text`, `number`, `element(tag, value)`, `heading(level, id, title)`, `link(href, title)`, `image(src, alt)`, `codeBlock(language, source)` |
| Identity and attributes | `className`, `elementId`, `href`, `testId`, `attr(name, value)`, `attrNumber(name, value)` |
| Accessibility | `accessRole`, `label`, `checked`, `expanded`, `selected` |
| Layout | `gap`, `padding`, `fontSize`, `width`, `height` in integer CSS pixels and `grow` as a flex factor |
| [Components](components.silk) with children | `card`, `stack`, `layer`, `scrollView`, `disclosure`, `buttonBox`, `dialog`, `popover` |
| Components without children | `nav`, `actionLink`, `note`, `spacer`, `divider`, `caption`, `paragraph`, `textField`, `textArea`, `checkbox`, `select`, `toggle`, `button`, `dialogButton`, `popoverButton`, `slider`, `numberField`, `colorField` |

Text and attribute values are HTML-escaped. [Allowed names](names.silk) include semantic HTML, tables, code, and a subset of inline SVG. Use `className` repeatedly to combine classes. Other duplicate attributes fail. Raw HTML, scripts, event handlers and arbitrary style attributes are unavailable. URLs accept relative addresses and HTTP(S), plus mailto and tel for links. SVG use references must be local fragments. Supply tag names, attributes, and design values from trusted view code. The API does not sanitize arbitrary documents or enforce every HTML content model. [Markdown](../markdown/) can render escaped content into the same builder.

Use `popoverButton` with a `popover` of the same ID, or `dialogButton` with a `dialog`. The latter requires a browser with declarative command support. Buttons support primary, secondary, danger and ghost tones. Plain buttons expose a `data-loom-action` for a host listener. `toggle` is a labeled checkbox with switch semantics. Numeric controls accept a `Range` with decimal strings for min, max and step, including an empty string for browser defaults. `openCode(language)` opens both `pre` and `code` for custom highlighting and requires two closes.

## Running a model

[The routing and timer tests](runtime_tests.silk) show a complete `Program<Pages, Message>`. Mount a program with `Runtime<Pages, Message>.mount(allocator, initial, app, nowNs, "/about")`. Mount collects subscriptions, delivers the initial location and settles all updates. Inspect the result with `model()` or `path()`. Use `render(&mut html)` to run the program's view inside a fresh document or fragment.

* `subscriptions` describes current bindings with `listen(kind, token)`, `shortcut(key, modifiers, token)` and `every(key, periodNs, token)`. An application chooses each numeric token. The runtime rebuilds bindings after each update round and reuses their storage. Duplicate active timer keys fail. A zero period disables the timer.
* `handle(model, token, event)` may return a message per matching binding. All handlers for an event see the same model. Copy any event data needed after delivery. Broadcasts include resize, backing scale, appearance, window focus, close requests, menu actions, file drag, animation frames and location.
* `update` mutates the model and can queue further messages or request navigation through its inbox. The last location request in a round wins. The runtime processes replies in FIFO rounds. The cascade limit clears excess work after 100 rounds and returns an error. Recreate the runtime after an allocation or subscription error.
* Hosts call `send`, `navigate`, `keyDown` and `deliver` for synchronous delivery. These return the number of messages processed. Use `post` and `settle` to batch messages. Use `wants` to check subscription demand. Drive `advance(nowNs)` with a monotonic clock and schedule wakeups using `nextDeadline()`. Timers preserve their phase across unrelated updates. A delayed wakeup coalesces missed periods in constant time per binding.

[Event dispatch](dispatch.silk) takes a root-to-target path from [SilkUI](../silkui/) or an equivalent host. The callback receives the model, input, propagation step and a capture flag. Target capture precedes target regular handlers. A reply can post a message, stop propagation or prevent the default action. Unhandled shortcuts skip repeats and unmodified printable keys in inputs. Pass the nearest link's URL as `href` to handle unmodified primary clicks on root-relative links. Use `latest(inputs, index)` to coalesce consecutive moves or scrolls to the same target before dispatch.

[Retained rows](virtual_list.silk) preserve mounted IDs across list edits. On a revision or count change, pass the previous mounted rows, new count and an index-to-key function to `Retained.wanted`. The rows must have unique IDs and keys, in increasing index order. On success, feed `before()` and `after()` into `silkui.virtual_list.VirtualList.remap`. A bounded neighborhood search handles small edits. Larger moves and removals share a single pass over the new keys.

## Host requests and ports

An update can call `inbox.request(name, payload)` to start work in the host. After the runtime settles, iterate from zero to `rt.requestCount()`, read each `rt.request(i)` and copy any data the host will need later. Call `rt.clearRequests()` after draining. Requests preserve issue order across update rounds and borrow their contents from the runtime until the next mutation.

Register responses with `subs.port(name, token)`. On completion the host calls `rt.postPort(name, payload)` on the runtime thread. It delivers `Kind.Port` with `event.name` and `event.payload` to every exact name match in the **current** subscription set. A screen that has stopped listening receives no late replies. Hosts own scheduling, cancellation and any request IDs needed for out-of-order results.

## SilkUI trees and windows

[The tree driver](tree.silk) runs a typed model against a retained SilkUI tree. The [test application](tree_tests.silk) defines both an HTML view and a tree view. Supply the runtime, tree view and input callback to `Driver.make`. The tree view applies mutations to the existing tree and returns a SilkUI status. Keep the node and layout arrays alive for the lifetime of the tree. Call `driver.send` or `driver.deliver` to update the model and mark its view dirty.

* `frame` renders dirty models and measures changed layout. Layout listeners receive new geometry on attachment, replacement and actual changes. If a listener changes the model, the driver repeats up to eight passes, then reports `needsFrame` to defer more work.
* `feed` sends the cancelable primary record through Loom before applying SilkUI defaults. The driver also delivers secondary records such as focus, click and input. Record generations protect recycled node IDs. Copy borrowed event data before retaining it.
* `Harness` retains dispatcher state between interactions. It supports clicks by position, label, text or role, dragging, key presses and typing. Pass lower-level SilkUI inputs to `input` for gestures, clipboard commands or IME composition. The optional allocation test below exercises 1,000 idle frames and 1,000 clicks without further allocations after warmup.

[The window host](host.silk) requires the package build for the `window` dependency. Call `Host.make` with a driver, window ID and initial content size. Mount the model with the same time origin as the platform. For each event, call `headless` or `native`. The host filters window IDs and delivers resizes, scale changes, focus, appearance, menu actions, file drags and close requests. It advances timers and animation subscriptions on frame ticks and requests further frames while either remains active. A close subscription intercepts the request. The application owns the queue and closes the window when the returned `WindowTurn.close` is true.

When `WindowTurn.frame` is true on X11, `host.present` renders SilkUI paint styles into a caller-owned pixel buffer and presents it. Supply styles indexed by node ID, including any text masks. Both adapters service clipboard requests and position the input method at the focused field. X11 updates the input context when its bounds or activation change. Native dialogs, automatic startup of a split application thread and automatic conversion from HTML views to retained mutations remain open. Timers currently use frame cadence.

Run the [window tests](host_tests.silk) from the repository root. The optional X11 test needs an unobscured disposable 24-bit X server such as Xvfb on the selected display. It reads back both the button and backdrop pixels, then exercises paste and cut with Japanese text.

```sh
silk run --target loom-host-tests --backend=direct
silk run --target loom-host-tests --backend=llvm
LOOM_X11_TEST=1 silk run --target loom-host-tests --backend=direct
```

## Declarative tree views

[loom.ui](ui.silk) builds a retained SilkUI tree from a declarative view, like upstream Loom's `View<M>` and `Node<M>`. The view is a plain function from the model to a node:

```silk
fn view(m: &Counter, h: &View<Msg>) -> Node<Msg> {
  return h.column().padding(8).gap(4)
    .child(h.number(@cast<i64>(m.count)))
    .child(h.button("Add").width(80).hover("background-color:#eef").disabled(m.count >= 10).onClick(Msg.Add))
}
```

The easiest host is the [tree driver](tree.silk): `Driver<A, M>.declarative(allocator, runtime, nodes.len, view)` renders when the model changes, runs layout, routes events and works with `Harness` and the window host like a hand-written tree view. To drive it yourself, make one `Ui<M>.make(allocator, nodes.len)` per tree, call `ui.render(&mut tree, model, view)` after every update and `ui.dispatch(&mut runtime, view, &input)` for every event. Keep the tree alive between renders, because it holds the root and focus.

* **Diff.** The first render creates a container box and makes it the tree root. Later renders reconcile each parent's children with [loom.diff](diff.silk), keep the tree IDs of matched nodes and only write what changed. Use `key` or `keyText` on siblings that move. `fragment`, `when`, `each`, `enumerate` and `none` build conditional and repeated children without wrapper nodes.
* **Events.** `dispatch` reruns the view in dispatch mode and calls only the handlers for the event's kind, then delivers them along the event path with capture, target and bubble phases. Handlers return a message or a `Reply` that can stop propagation or prevent the default. Unhandled key presses and root-relative link clicks fall through to the runtime as with [dispatch](dispatch.silk). A view that changed shape since the last render is not dispatched to; render first.
* **Styles.** `style`, `hover`, `active`, `focused` and `focusVisible` take CSS declaration blocks, and shortcuts such as `width`, `padding`, `gap`, `grow`, `background`, `color`, `cursor`, `transition`, `customProperty` and `dragRegion` add to them. Each changed node is cascaded with `tree.applyCss`; `ui.metrics` sets the viewport and font units. The driver restyles state styles after hover, press and focus changes; hosts that drive `Ui` directly call `ui.restyle(&mut tree, hover)`.
* **Lazy subtrees.** `h.lazy(key, version, || view)` copies the last render's subtree while `version` matches, without running the view or diffing its children. The version must cover everything the subtree reads, including nested lazy subtrees. Dispatch always runs the view.
* **Change log.** `ui.watch(true)` makes each render record what it did to the tree in `ui.changes` (created, class list, text, scroll offset asked, released), with copies of class, `href` and style strings; call `ui.clearChanges()` after reading it. A host with its own style or paint engine uses it to follow the tree, as [silk-loom](../silkui/xbench/README.md#silk-loom-the-loom-app) does.
* **Overlays and anchors.** `h.overlay(key)` makes a layer over the whole view, mounted under the container wherever the view declares it, so its events do not bubble into the declaring node. `anchor(key)` names a node and `anchored(key, options)` places a node below or above it with [silkui.anchors](../silkui/anchors.silk) after each layout.
* **Virtual lists.** `h.virtualList(key, count, options, itemKey, row)` mounts only the rows near its viewport. Give it a height. After each layout `ui.settle` measures the rows and asks for a new render when the window moves, which the driver does on its own.
* **Paint.** Each restyle also projects the node's cascade into a paint style, with text inheriting its parent's color. `ui.look(id)` returns one and `ui.paints(styles[..])` fills a `[N]Paint` by tree ID for `silkui.paint.render` or `Host.present`. Images, decoration lines and glyph masks are not kept.
* **Behavior.** `prevent(actions)` skips the tree's default actions, `capturePointer(when)` keeps pointer capture during a press, and `reveal()`/`revealWhen(when)` scroll a node into view after the layout of the render that first asks, and `scrollTo(x, y)` sets a scroll position whenever it changes. `valueRange`, `posInSet`, `setSize`, `atomic`, `busy`, `invalid`, `modal`, `multiSelectable`, `indeterminate`, `roleDescription` and `valueText` go to assistive technology through `ui.relations(tree, out)`, which fills an id-indexed `[N]Relations` for `access.updateWithRelations`. While a view builds, `h.anchorRect(key)` and `h.anchorPressed(key)` read the last layout box and press state of a named node.
* **Editing.** Inputs take `multiline()`, `editMode(config)` (a `silkui.edit.EditConfig`), `forceValue(revision)` (puts the view's text back over what the user typed whenever `revision` changes) and `select(anchor, focus, moves)` (applied whenever `moves` changes). `Driver.feed` hands them to the host's editors through `ui.edit(tree, runtime)`. Managed editing hosts use `editable(view, revision, moves)`, `textScope(key)`/`textUnitScope(key)`, `textWeight(bytes)`, `selectText(anchor, focus, moves)` and, for a popup, `anchoredToCaret(view, options)`; `ui.edit` registers them with the host's `hosts`. `subscribeGeometry()` and anchored nodes are listed by `ui.geometryIds(out)` for hosts that lay out remotely.
* **Images.** `h.image(url)` and `h.icon(url)` name sources. The first URL a view names is resource 1, and the same URL shares one resource and loads once. Hosts take loads with `ui.nextLoad()`, `ui.sourceUrl(r)` and `ui.sourceIsIcon(r)`, then answer with `ui.supplyImage(r, width, height, pixels)` or `ui.settleSource(r, ok)`. `Driver.sourceEvents()` delivers `onLoad` or `onError` to every node showing the source, including nodes that show it after it loaded. Painters read pixels with `ui.pictureOf(id)`, and `ui.releaseImage(r)` drops them. [ui_paint](ui_paint.silk) draws them on the native canvas in the content box, placed by `object-fit` and `object-position`. [UiImages](ui_images.silk) serves those loads with `loom.images`: call `pump(&mut loader, &mut ui)` each frame. It loads `http:`/`https:` URLs from the network and `file:` URLs and paths from disk.
* **Canvas.** `h.canvas(commands)` draws `silkui.canvas_command.Command`s in the node's content box. Painters read `ui.canvasOf(id)`: the commands and a `revision` that changes only when they do.
* **Motion.** `transition` declarations animate opacity, color, background, border color, radius, translate and the layout lengths between renders, and `starting(block)` gives the `@starting-style` a node appears with. The host sets the clock with `ui.at(seconds)` before a frame and calls `ui.tick(tree, seconds)` while `ui.animating()`; looks carry `transparency` and `translateX`/`translateY` for painters.
* **Fonts.** `Part.fonts` declares a component's fonts as upstream `Component.fonts` does; `driver.fonts(programFonts, &mut fonts)` gathers the program's and the mounted children's after a frame, for the host to load.
* **Text.** Each node's font (size, weight, style, family list and line height) inherits from its parents' cascades like CSS, readable with `ui.font(id)`. Give the view a measurer with `ui.measureWith(hook)`, and text nodes get layout measurements in their own font; changed text and parent font or color changes reach unchanged descendants. [TextMeasurer](ui_text.silk) measures with [silkui.text](../silkui/TEXT.md): make one over a `TextSystem` with the faces and pass `measurer.hook()`. It registers one shaping style per font. A `Measurer` from [loom.ui_font](ui_font.silk) can wrap any other text engine.
* **Child components.** A `Part<A, P, CM, O>` gives a component's `init`, `same`, `propsChanged`, `update` and `view`. `h.child(part, key, props, map)` mounts it with its own model and messages, keeps the model while the key and part stay, calls `propsChanged` when `same` says the props differ, and passes each output through `map` to the parent. Child handlers take part in the same capture and bubble walk as the parent's; a parent sees child updates as rendered messages. Use `h.allocator()` for props that own their data. Optional `subscriptions` and `handle` give an instance its own timers, shortcuts and other runtime events, scoped by its route; the driver collects them after each render and sends their events to that instance. Optional `shares` derives values for descendants by type, and `h.shared<T>()` reads the nearest one: a view that read a value renders again when it changes, appears or goes away, even when its parent does not. The driver's root shares with `ui.share<T>(value)`. Hosts that drive `Ui` themselves pass `ui.extension()` to `runtime.extend` and call `runtime.collect()` after rendering children.

[The tests](ui_tests.silk) port upstream's chained builder, control flow and event trace view tests, and cover the driver, lazy subtrees, overlays, virtual lists and child components. Grid track sizes, painted images, canvases and image sources are not in `loom.ui` yet.

## Application scheduling and canvas frames

[Background commands](compute.silk) run on a SilkUI work pool. Pass a pool handle, group ID, optional wake callback, owned input and worker function to `Compute<T>.start`. The worker should check its cancellation token during long operations. Consume the result once with `poll`. Dropping a task requests cancellation. A `Latest<T>` slot cancels a prior command when a replacement starts successfully. When `T` is the application's message type, `slot.deliver(&mut runtime)` runs the update on the application thread. [The command tests](compute_tests.silk) cover wakeups, delivery, replacement and cancellation before and after the worker finishes.

[Command slots](commands.silk) serialize work with owned inputs and typed progress and final messages. Create one `Slot<Input,Message>` per operation. Call `queue` for FIFO delivery, `latest` to replace pending and running jobs, and `cancel` or `close` to retire work. Application workers drain before replacements start. Blocking I/O workers can detach on cancellation. Use `inbox()` for messages that survive a replacement and `port()` for messages scoped to the current running worker. Poll on the update thread, process each message and call `completeFinalDelivery(run)` after handling a final message. `takeDanglingWarning()` reports requests for ports outside a running worker. [The command scenarios](command_tests.silk) use real gated workers to check cancellation, ordering and stale messages.

[Delayed commands](delayed.silk) provide one-shot messages on the host's monotonic clock. Key them by screen identity and a static slot name, or use an empty name for independent timers. Call `poll(now)` until empty, then schedule the host's next wake from `nextDeadline()`. An owner can cancel all its commands via `unmount`. Delayed work and worker slots do not require stackful fibers.

Use [a split runtime](split.silk) to keep layout, editor state and presentation responsive while application updates block. `Link<M,V>.make` takes a shared allocator and an optional engine wake callback. On the application thread, mount a Loom runtime and pass it to `link.app.run` with a function that projects the model into an owned, transferable view snapshot. On the engine thread, send messages, ticks, geometry changes, port replies and close requests with `link.engine.send`. Call `poll` to apply the newest snapshot, handle the queued port requests in order and clear `requests` after consuming them. Use `schedule.hasPendingInput()` to track acknowledgements independently of frame demand. Call `schedule.layout()` after the requested frame. Close the engine and join the application thread on shutdown. [The two-thread test](split_tests.silk) types into an editor while the application is blocked. The host chooses how to apply snapshots to its tree and which controls use engine-owned state.

[HostClock and HostPools](host_services.silk) let child applications share their parent's clock and pool handles. Mount the runtime at `clock.nowNanos()`. For animation, call `engine.tick(&clock)` on display refreshes while `schedule.flags.wantsFrames` is set. For timers, wait on the engine callback with `clock.waitReady(&waiter, schedule.nextDeadline())` and tick at the deadline. The engine allows one outstanding tick and coalesces missed periods. `HostClock.virtual(sync, now)` advances a shared mark for deterministic tests. A virtual wait consumes an already posted wake or advances immediately to its deadline. A wait without a deadline returns false when no wake is ready.

[CanvasHost and CanvasPresenter](canvas.silk) share a mailbox across renderer and application threads. A `CanvasHost` can attach to a presenter after the application starts. Open a surface, then present an owned `Vec<u32>` of premultiplied RGBA pixels. Allocate transferred buffers with a thread-safe allocator that outlives all handles, jobs and retained frames. A newer frame replaces a pending frame for the same surface. Use `takeInto` to recycle a `TakenCanvases` batch and `apply` to update native canvas layers. For CPU composition, enable `keepLatest` before presenting and call `compose` to stretch, clip and blend the latest frame.

[CanvasRasterizer](canvas_raster.silk) takes device-space graphics primitives. Change the revision key whenever content, scale or subpixel placement changes. Identical requests skip copying. With the default delay the last revision becomes eligible after 250 ms without changes. Schedule `poll` at `nextDue()` and on worker wakeups. Removing or replacing a surface cancels stale work. [The tests](canvas_tests.silk) check coalescing, late attachment, closing, pixel agreement with native layers and a grid of 800 commands. These CPU paths require explicit host calls. Texture resources, shared GPU surfaces, synchronization fences and automatic canvas mutation dispatch remain open.

## Managed native images

Use [`loom.images`](images.silk) or the `loomImages` package alias. `Images.make(sync)` accepts a thread-safe allocator that must outlive the queue. Enqueue a resource ID with `file` or `url` for PNG and JPEG, or use `fileIcon` and `urlIcon` with a square SVG size. Call `poll()` in the host loop while `pending()` is true. When it returns true a resource changed state. Assign a loaded `image(id)` directly to a SilkUI paint style. The pixels are borrowed until the next queue mutation. [Native Album](guide/native/album.silk) shares the same pixels between thumbnails and the full-size view.

By default the queue starts a pool of two workers on demand. To reuse an existing pool and wake the host on completion, use `Images.pooled(&pool, group, wake)`. Up to two requests run concurrently. Cancellation, replacement and release invalidate in-flight results. A replacement keeps the old pixels visible until a successful decode. `release(id)` frees them immediately. Missing files, transport errors, HTTP status failures, malformed data, oversized resources and worker startup failures have distinct errors. The queue caps encoded input at 16 MiB and decoded images at 16,777,216 pixels. HTTP uses 15-second I/O timeouts and up to five same-origin redirects. For HTTPS import [`loom.images_https`](images_https.silk), assign `images.secure = images_https.get` and link with `-lssl -lcrypto`. Standard library DNS and in-progress I/O can delay worker shutdown. A cancelled worker checks for cancellation before decoding and its result is discarded. Automatic GPU tile release and web-font requests remain open.

```sh
silk run --target loom-images-tests --backend=direct -O3
silk run --target loom-images-tests --backend=llvm -O3
```

[The tests](images_tests.silk) use the guide assets and a temporary loopback HTTP listener. They cover cancellation before and after starting work, release followed by immediate reuse of the same ID, malformed inputs, startup and shutdown, redirect handling and a missing HTTP image.

## Multiple windows

[The Mirror application](mirror.silk) drives two windows from one model. Each `loom.host.Window` keeps its own SilkUI dispatcher, geometry and `loom.tree.Surface`. Capture each root with `host.display()` or `window.display()` and pass their values to [`DisplayMetrics.syncSnapshot`](display.silk). Unknown roots have scale one, and updating a root leaves all others unchanged. Calling `window.feed` temporarily switches the host to that surface and restores the main window even on error. Mark the secondary surface dirty after updating the model through the main window. The [headless tests](mirror_tests.silk) exercise independent focus, updating the count in both directions, all three close paths and reopening.

Run the [native example](mirror_app.silk) from the repository root on X11. The second command opens the secondary window through the UI, checks that the first button changes, and compares every pixel of the primary window against the CPU render. Use an unobscured disposable 24-bit X server for this check.

```sh
silk run --target loom-mirror
silk run --target loom-mirror -- --check
```

The example renders text with the packaged font, Silk text shaper and vector rasterizer. The window API uses explicit lifecycle calls. Automatic window declarations, thread separation and multi-platform launchers remain open.

## Notes

[Notes](notes.silk) combines a multiline editor, resizable sidebar, word count, status and dirty indicator with a toolbar for creating, opening, saving, copying and appending notes. The host checks for unsaved work on close. New and Open replace the current note immediately. The default disk adapter reads UTF-8 and writes atomically. Use a custom `Disk` to replace these operations.

```sh
silk run --target loom-notes
silk run --target loom-notes -- --check
```

The [X11 application](notes_app.silk) uses an in-window path prompt. Type a path and press Enter to open or write it, or Escape to cancel. Saving replaces any existing file at that path. The app forwards a worker greeting to the model through a named port. The check opens a real window, waits for the greeting, clicks the editor, types, renders and samples a pixel. Text drawing uses the bundled font and a per-window glyph cache. Use Ctrl+N, Ctrl+O, Ctrl+Shift+S, Ctrl+Shift+C or Ctrl+Shift+V to invoke the toolbar actions. [The editor view](notes_page.silk) wraps glyph clusters, positions the caret by mouse, supports Shift-click and drag selection, and scrolls with the wheel or caret. It caches the word label and row offsets, reflows from the preceding row on text edits and draws visible rows. Bidirectional caret mapping, full IME rendering, desktop menus and native file pickers remain open. The [headless tests](notes_tests.silk) cover menu and dialog events, stale dialog IDs, clipboard, appearance, file drops, multiline UTF-8 save and reopen, pointer capture and both decisions on close.

For interactive inspection on a trusted local machine, run these two commands in separate terminals from the same directory. With no environment setting, Notes opens no listener and keeps no journal.

```sh
SILK_UI_INSPECT=1 silk run --target loom-notes
silk run --target loom-devtools
```

[The debug adapter](notes_debug.silk) records note text, path, status, dirty state and sidebar width. Anyone with access to the socket can read the note, inspect previous text and inject input. Use sample data and a private working directory. Restoring a snapshot cancels a pending path prompt, keeps platform focus and appearance, and marks changed text or paths dirty. It never writes the file. The [debug tests](notes_debug_tests.silk) exercise this path through the same protocol as the standalone inspector, along with CSS, failed edits, comments, resolve, reset and picking.

## Example applications

The [SilkUI launcher examples](wasm/README.md) run one counter model in
a browser DOM, on a browser canvas and in an X11 window. The DOM target
supports the original page and worker entry points, SSR adoption, event
dispatch, frame and timer scheduling, history, virtual reports and ports.
The canvas and native versions share a retained SilkUI tree and CSS assets.
The [DOM demo](wasm/feed.silk) mounts an accessible feed of 100,000
variable-height messages. See the [Wasm commands](wasm/README.md#virtual-message-list)
for both main-thread and worker checks.

The separate [examples package](examples/README.md) runs the interactive
component gallery, all 15 Showcase cases, Counter and Todo. Run
`silk run --target tests` and `silk build --target demo` in that directory.
With Chromium and Playwright installed, use `node host.cjs gallery` to open
the gallery or `node browser_tests.cjs` to check the upstream scenes.
The [optional native package](examples/native/README.md) runs the same
models in X11 using WebGPU or CPU rendering. It includes real window
readbacks, interaction tests, a display-free scene benchmark and a
comparison against all four upstream Gallery PNGs. The same package includes the [native navigation Reader](examples/native/reader.silk) with cancellable background loads, push transitions and a Share sheet.

For terminal emulation, see the optional [Ghostty packages](../ghostty/README.md)
and [Loom adapter](ghostty.silk). They include the native PTY and X11 demo,
an [interactive browser shell](wasm/README.md#ghostty-terminal) and a static HTML view.

## L0 scheduling

[loom.l0](l0.silk) implements the input ordering and pool scenarios from Loom's L0 architecture experiments. `OrderLoop` routes Enter based on the current modal generation and settles each input before routing the next. Set input and work budgets in `make`. Use generation zero for root messages. The [tests](l0_tests.silk) check modal dismissal, stale deliveries, fairness and delayed completion.

Each `PoolRuntime` wraps one latest-job slot on a SilkUI work pool. Start a computation with `latest`, check its cancellation token during long operations, and consume progress and completion with `poll`. Replacing a job cancels active work and coalesces pending requests. Older results are filtered by serial number. Jobs use integer payloads and results.

[Structural props equality](props.silk) compares scalars, bitwise floats,
UTF-8 strings, ByteBuf values, arrays, slices, tuples, options, enums and
public structs. Use `same(&a, &b)` as a component's comparison callback.
For growable lists, pass their slices. Private fields in the compared type
or a variant payload cause a compile-time error.

[Service contexts](services.silk) use typed capabilities and borrowed
providers. A full context contains a disk and telemetry. Narrow it to a
disk-only child, fork an editor with the same disk, or drop all services
for pure work. `ServiceCx.run` executes inline and queues the mapped result.
The [tests](services_tests.silk) use both upstream disk providers, a shared
read counter and a pure leaf. The [erased provider](neg/erased_service.silk) and [two-hop narrowing](neg/service_row_narrow_2hop.silk)
probes are valid Silk programs. [The open service tail](neg/service_row_poly_tail.silk)
executes a pure step with two different contexts and runs disk work
without exposing the other services to the job. The extra capabilities
are explicit generic parameters. Implicit original Silk effect-row inference
and suspending jobs have no equivalent in this probe.

Use `Services<Row>` for cloneable singleton handles such as clocks, pools and shared state. Give the row one public `Option<T>` field per supported handle type. The row owns its handles. A replacement drops the previous handle, and each lookup clones the selected handle. A child can keep that clone in owned props or in its model after its parent removes the provider. The [service tests](services_tests.silk) check reference counts across a real child mount, props change and unmount.

```silk
owned struct Handles { pub clock: Option<HostClock> }

var row: Handles = { Option<HostClock>.None }
var root = Services<Handles>.make(row)
root.provideService(HostClock.system())
var layers: [1]&Services<Handles> = { &root }
var scope = ServiceScope<Handles>.over(layers)
var clock = scope.get<HostClock>()
```

Pass borrowed provider tables nearest first. An empty field falls back to the next ancestor. Use `tryGet<T>()` for an optional capability. A missing required `get<T>()` traps with the type name. `provideService` returns false if the row has no matching field. Silk resolves field selection at compile time. Hosts can resolve the required handles before mounting a child.

For worker jobs use [Scheduler<Row>](scheduler.silk) with a sendable row. Construct one scheduler with `Scheduler<Row>.make(syncAllocator, row)`. Pass an App or IO pool handle to `slot<Input,Message>`, then call `queue` or `latest` with that slot, an input and a function accepting the scheduler, input, cancellation token and progress port. For a single result use `compute`, which omits the port. The slot keeps its usual cancellation and final delivery rules. Each job holds a shared registry handle. Calls to `get<T>()` or `tryGetService<T>()` clone the current provider under a short lock. Replacing or removing it affects future lookups, including those in running jobs. The [scheduler tests](scheduler_tests.silk) cover replacement during work and removal while a command waits for delivery acknowledgement.

From the repository root, `sh loom/neg/check` runs the positive scenarios
and requires the expected compiler diagnostics for private struct fields,
private variant fields, telemetry from a disk-only scope and disk access
from an empty scope. It also checks missing required services, rejects
escaped provider scopes and disallows borrowed fields in inherited
view state. Set `SILK` to override the compiler path.

## Restarting a development session

[Keeper](keeper.silk) saves an application's inspector model, logical window size and [tree state](keeper_tests.silk) in the upstream JSON format. For [Notes](notes_app.silk), opt in at build time and set a trusted local file path. A keep file includes unsaved text in plain JSON. This example uses a private temporary directory.

```sh
export SILKUI_KEEP="$(mktemp -d)/notes.json"
silk run --target loom-notes --cfg loomKeep
```

Restart with the same environment to load the previous session. When there is no keep file, `SILKUI_STATE` can name a state file from `silk-ui.save`. With only `SILKUI_STATE`, the file is read once and never overwritten. Builds without `--cfg loomKeep` ignore both variables. Saving an inspector model is limited to 256 KiB. Notes marks restored text as modified if it differs from the initial document. The inspector server stays off unless separately enabled.

For another application, call `Keeper.fromEnvironment`, apply `size()` before opening the window and call `apply` after mounting the runtime with the same typed restore callback used for inspection. Attach a journal when keeping state. After layout call `resized` and `tree.track`, and request another frame when `track` returns true or `tree.restoring()` is true. Otherwise call `saveRuntime`. It reuses the latest recorded model and skips writes for unchanged state. Alternatively, `save(sequence, modelJson)` takes pre-serialized JSON and a sequence number that changes with the model. Writes use atomic replacement.

Tree paths refer to child positions, so they survive changes in numeric node IDs. The second layout restores focus once. Scroll restoration retries for up to 120 turns while styles and content load. The caller handles any app-specific scroll state outside the tree, such as the Notes text page. Field-level migration of arbitrary model types still needs an application callback.

## Program inspection

[The inspector](inspect.silk) implements the local `silk-ui` program extension. [The counter test](inspect_tests.silk) demonstrates attachment, commands, notifications, state files, live panel rendering and restore. The same test exercises DevTools edits and frame history.

1. Supply a snapshot callback and message formatter to `Journal<A, M>.make`, then call `runtime.attach(journal)`. The snapshot callback fills a human-readable model and optional JSON state. Return false to suppress saving. Attach records the initial model. The [journal](journal.silk) keeps the latest 200 steps in a ring, recycles their buffers and discards saved JSON over 256 KiB. Detach to release the history. No serialization or recorder allocation runs by default.
2. Create one `SilkUi<A, M>` per client with a typed restore callback. Feed JSON requests to `serve`. It supports `hello`, subscriptions, `silk-ui.program`, `silk-ui.messages`, `silk-ui.model`, `silk-ui.restore` and `silk-ui.save`. The latter two support local state files when the trusted host sets `allowFiles`. A successful save atomically writes a JSON object containing the step and model. Restore copies the requested state into the session. Call `apply` on the next host turn and mark the tree driver dirty if it returns true. It appends a DevTools step and preserves command side effects.
3. Poll `topic` for `silk-ui.message` and `panel` for `silk-ui.view.program`. An open panel emits a reset batch followed by changed rows. Pass a remote click's node ID to `panelClick` to see a model diff or request a restore. The diff uses common prefixes and suffixes, followed by a longest common subsequence of the middle up to a million cells. Larger middles fall back to deletion and insertion.

[Local DevTools](devtools.silk) offers element picking, hover and selection bounds, searchable element and change lists, edits with comments and resolution, and a 120-frame history. Call `Devtools.apply` with the application's current CSS after a render to layer edits on top. The node generation prevents an edit moving to a recycled ID. `suggest`, `complete`, `step` and `fieldCss` implement the declaration editor and Design field conversions.

These APIs cover a subset of the upstream inspector. The CLI and MCP bridge, complete remote protocol and full remote DevTools controls remain open. The [native inspector scenes](examples/native/README.md#inspector-scenes) cover visual comparisons. The session reports port requests as work. Full asynchronous command traces, automatic model reflection and automatic mutation and reuse counts remain open.

## Inspector transport

[The inspector adapter](inspector.silk) connects the [query package](../ui_inspect/) and [local channels](../ui_inspect_server/) to a single SilkUI tree and a Loom host. Use a package build. [The integration tests](inspector_tests.silk) show how to open a local session and a TCP session side by side.

1. Make `Inspector<Model, Message>` with your typed restore callback. For local sessions call `inspector.server.openLocal()`. For a socket explicitly call `inspector.server.listen(address)`. Only use a trusted development environment. The connection is unauthenticated and supports input. State file commands are disabled by default.
2. Call `poll` periodically even when idle. Each call processes at most one request. Input commands pass through the same SilkUI event dispatcher as window input. The adapter settles model and view changes before the next input. Call `apply` on the next host turn for deferred state restores. Schedule a frame when either reports a change.
3. After drawing, call `afterFrame(&host, &tree, treeChanged)`. It queues subscribed tree changes, frames, initial roots, event sequence changes, program messages and Program panel mutations. Pass a change flag covering application and tree edits.

Send a protocol 3 hello first to keep a socket session open. A different first request gets one reply and disconnects. Supported operations include query, snapshot, tree, basic node inspection, stats, roots, hit testing, hover, click, pointer, scroll, key, press, typing and the program extension. Tree names use an explicit label, node value or the first descendant text of a widget. Both pick results and logged events include the full path from root to target. Multi-root filtering, complete computed styles and input for arbitrary extension panels remain open.

To expose stable test IDs, set `inspector.targets.testId` or the window's `settings.targets.testId` to a function taking `(&Tree, u32)` and returning `str<'static>`. Return an empty string for unnamed nodes. The [Todo example](examples/native/todo_inspect.silk) names its draft input, Add button, list and footer. Both top-level and nested queries accept `testId`. The default is an exact match. Set `"exact":false` for a case-insensitive substring. Send `{"id":1,"cmd":"type","testId":"draft","text":"café"}` to focus the input and type four characters. The reply reports `typed` in Unicode scalars and `bytes` in UTF-8.

Use `{"id":2,"cmd":"wait","query":{"testId":"items"},"timeout":2500}` to wait for a matching node, or add `"gone":true` for its disappearance. The default timeout is 5000 milliseconds. The inspector checks the condition during normal frame and layout updates and when the timeout expires. Each session allows one pending wait. Other commands and sessions continue to run.

[Synthetic input](synth.silk) accepts modifier names such as `["shift","control"]` and numeric masks. Each connection tracks held modifiers between `key` down and up requests. Explicit modifiers override the held mask for that request. The inspector derives shifted characters and physical key codes using a US keyboard layout. You can supply a different `code`. Use `times` for repeated presses and `count` for repeated clicks, each from 1 to 1024. Pointer targeting checks the visible part of a widget and fails if no sampled point can reach it.

The [accessibility audit](audit.silk) checks visible controls and images for missing names, click listeners without roles or keyboard focus, and pointer targets smaller than 24 by 24 CSS pixels. Send `{"id":3,"cmd":"audit"}` for the whole tree or supply a target to review one subtree. The response includes `checked`, the total issue `count`, and the first 200 issues with affected nodes.

To include text contrast, call `pollPaint` with the latest pixels and a node-indexed slice of `Sample` values. [Notes](notes_app.silk) supplies these alongside its screenshot frame. Colors use `0xRRGGBBAA`. A transparent background inherits its nearest opaque ancestor. Mark an unknown or non-solid backdrop with `unknown`. The audit skips uncertain or translucent colors and applies a 4.5 contrast threshold, reduced to 3 for text at least 24 CSS pixels high.

The [event log](event_log.silk) keeps the last 500 events dispatched through the inspected tree. Window hosts enable it when inspection starts. Custom hosts enable it on the first inspector poll, or can set `host.driver.history.enabled = true` before initial layout. Inspect only trusted data, since input events include the field value and key events include the key. Normal uninspected hosts allocate no event history.

Send `{"id":3,"cmd":"events","since":12,"limit":50}` to read up to 50 of the newest events after sequence 12, in chronological order. Omit both filters for the entire retained log. Each record has a sequence, frame, kind, target and path, plus event-specific details such as pointer coordinates or layout bounds. The response and the `events` subscription both report `next`, the next sequence to be assigned. Use the last sequence you read as `since` on the next request.

The Program tab subscribes to `silk-ui.view.program` while open. The [view host](view_host.silk) replays the initial reset and subsequent mutation batches in a private tree. Its text rows include the journal, commands, model diff and restore action. Clicking a row sends `viewEvents` with the original target and path. Lost updates trigger a fresh subscription, and closing the tab stops rendering the view. This supports the built-in Program view's text and click operations. Generic extension styling, images and keyboard input remain open.

[The design adapter](design.silk) handles `setStyle`, `resetStyles`, `edits`, `comment`, `resolve`, `highlight` and `pickMode`. It supports base, hover, active, focus and focus-visible declarations and keeps a shared edit log across inspector connections. Node generations prevent old edits from affecting recycled IDs. The overlay handles dimensions, spacing, position, flex settings, alignment, colors and simple borders and radii. CSS syntax and property support are checked using the Silk CSS parser. Its property catalog includes properties the native renderer cannot display, such as font changes in Notes. The `resolve` command validates the whole batch before changing any entry. It returns the resulting entries, sequence number and number of changes. The protocol currently returns a reduced change record without full target ancestry or original CSS.

Send `{"id":4,"cmd":"highlight","role":"button","selected":[3,5]}` to outline every button while marking two nodes as selected. Send an empty `highlight` command to clear both sets. The `hello` response includes the current `highlight` and `selected` IDs. Subscribe to `highlight` for subsequent updates. Each update carries `nodes` and `selected` arrays. Notes draws these outlines over the live application.

Hosts that use this feature should call `inspector.design.suspend(tree)` before replacing application styles, `design.layout` after rebuilding the tree and `design.paint` over the frame's paint records. For pointer picking, intercept mouse movement and presses using `design.point` while picking is active and render the hover and selected targets. [The Notes launcher](notes_app.silk) demonstrates these steps. It draws one hover and one selection outline. A control that updates its own style while edited may need a fresh render after reset.

## GPU live frames

[The native host package](native_host/README.md) runs a retained tree styled by `silkui.styled` in a native window with WebGPU presentation, under the [retained inspector](retained_server.silk). It turns on the inspector's `liveFrames`, so a `screenshot` answers with the next presented frame read back from the GPU (`"source":"gpu"`), and `performance` reports `gpuMs`. The package is separate so that Loom itself does not need Dawn or the window bridge library.

## DevTools window

Run [the X11 client](devtools_app.silk) against a trusted protocol 3 inspector. Without `--connect` the address is `1`, the local socket `silk-ui-inspect.sock`. A socket path or loopback TCP port is also accepted.

```sh
silk run --target loom-devtools -- --connect tcp:9229
silk run --target loom-devtools -- --check
silk run --target loom-devtools -- --check-live
```

The client retries disconnected sessions once per second. It subscribes to tree, frame, pick, edits, event and message notifications and coalesces refresh requests. `--check` uses an in-memory protocol fixture, verifies outgoing style and restore requests and presents a frame to X11. `--check-live` connects to a running Notes inspector, waits for its tree and message log, selects the root and renders its details.

- Filter the element tree by role, kind or name. Click the disclosure arrow to fold descendants. Up and Down move the selection. Hover and selection highlight the corresponding app nodes. Pick selects the next node pressed in the app. Escape clears a selection and R refreshes.
- Open Program to inspect the view rendered by the application. Click an earlier step to see its model diff, then click Return here to restore that step.
- Open Events to follow dispatched events, newest first. Click an event to reveal its target in the tree. When you scroll back, new entries keep the visible rows in place until they leave the retained history. Pause stops automatic refresh.
- Select a message to inspect the model diff. Restore this step asks the app to restore the saved model on the next host turn. The journal keeps at most 200 steps and skips oversized snapshots.
- Enter CSS for the selected node, for example `width: 120px; background-color: #1458ac`. Press Enter or Apply. Tab completes a declaration. Up and Down step the last number, with Shift for ten and Alt for a tenth. Reset removes the node's edits. Press Enter in the comment box to leave a comment. Clicking a Changes entry resolves or reopens it.
- The filter, CSS, comment and design fields edit at the caret. Click to place it, or use Left, Right, Home and End. Backspace and Delete remove the character on either side. A value wider than its field scrolls to keep the caret visible. The first click on a design field selects its value so typing replaces it, and a second click places the caret.

Embedded DevTools use the same [client and renderer](devtools_panel.silk)
over a local channel in the application's process. Set
`SILK_UI_DEVTOOLS=window` or `SILK_UI_DEVTOOLS=dock` for the
inspectable Todo app or counter. The separate `SILK_UI_INSPECT`
setting can enable a socket simultaneously. From `loom/tasks`, run
`silk task native devtools embedded --dock` for Todo or
`silk task native devtools embedded --check` to test both modes.

[The window host](window_loom.silk) keeps the panel outside the application
tree. `launchRetained` takes a callback exposing the latest premultiplied
RGBA frame. The host presents this frame and optionally composites the
dock below it. The original `launch` supports renderers that present
their own frames and uses a separate window for DevTools. A retained
renderer also enables the [screenshot command](frame_capture.silk),
including node queries and `maxWidth` between 1 and 4096. Only the
application is captured. PNG encoding is synchronous and uses stored
deflate blocks. If a reply would exceed the 4 MiB line limit, request a
smaller width. The screenshot uses the latest completed frame.

Below 820 CSS pixels, the Inspector shares the middle pane with Messages,
Changes, Events and Program. Use its tab to edit CSS and comments, read the selected
message or restore a journal step. Widening the window brings back
the separate inspector pane. DevTools windows support widths down to
480 pixels.

The standalone client still lacks generic remote extension panels, a full box-model diagram, a session replay UI and the complete performance timeline.

## Record and replay a retained tree

Use [`loom.replay.Session`](replay.silk) to reproduce tree changes and compare event delivery in tests. This opt-in recorder stores every step in memory. The inspector's bounded Events tab only shows recent event summaries.

1. Create `Session.make(allocator)` and a SilkUI tree and runtime. Use the session's `apply`, `dispatch`, `dispatchAll`, `advance`, `frame` and `frameWithTracks` methods for the actions you want to reproduce. Each frame records the viewport and grid tracks and observes layout listeners.
2. Call `takeEvents` at the same points where the client would normally clear the runtime. Read any pending host requests first. The returned events retain their key, code, value and input type. Use the returned slice before the next take.
3. Call `replay` on a fresh tree and runtime with the same key rules and rendering resources. Use `replayInto` with a step count to inspect a prefix. Each recorded take checks the ordered events and clears the replay queue. Records after the final take stay in the runtime. The report counts mismatching takes and gives the first mismatch index, or the number of steps run when everything matches.

Keep the session alive as long as either tree uses text saved by it. Limit recording to trusted test data, since input values are retained. The [host tests](replay_tests.silk) compare snapshots, event records and all rendered pixels, check a prefix and remove a frame to verify divergence reporting.

## DOM hydration

[dom_example.silk](dom_example.silk) runs a model and view, serializes a fragment and returns browser mutations. In a fresh `Html`, call `h.hydrate()` before rendering one root element. Finish the fragment as usual. Put `h.markup()` inside the browser host's root and pass `h.mutations()` to the original Silk page's mutation consumer. Both borrow their storage from the builder and stay empty until a successful finish. Use the same base path on each side.

Node IDs start at 1 in preorder. `h.nodeId()` identifies the current open element. Call `h.listeners(flags)` alongside its attributes, using the masks from `silkui.event`. The client adopts elements marked with `data-silk-html` and text following numeric comments. Adjacent and empty text nodes keep distinct IDs. Textarea contents use a value mutation because HTML parses comments there as literal text.

Hydration accepts HTML fragments, classes, layout dimensions, links, roles, placeholders, disabled and read-only flags, input values, tab indices, IDs, language, direction, ARIA and data attributes. Names beginning with `data-silk` are reserved. Unsupported attributes, SVG, multiple roots and page envelopes fail explicitly. Use static rendering for the full static widget set. In particular, widgets that emit `type`, `src` or `title` need a separate host implementation. For a live button, follow the explicit `open("button")` pattern in the example. Keep the markup valid for the HTML parser, including explicit table sections.

[loom.dom](dom.silk) exposes `Batch.make(allocator)` for later updates. It encodes the 45 the original Silk DOM opcodes, including template definition and cloning, styles, input revisions, prevention rules, graphics, font and image resources, geometry and virtual spacers. IDs are positive. Zero means append for `insertBefore`. Supply trusted styles, resources, element choices and operations. Check `error()` before sending `bytes()`. On failure the bytes stay hidden until `clear()`, which also reuses capacity. The host chooses how to diff properties, assign stable IDs after the first view and schedule updates.

[loom.dom_event](dom_event.silk) reads a single browser event with `decode(bytes, pathScratch)`. Its result borrows both buffers and contains `input` for `loom.dispatch`, bounds, wheel deltas, selections and transition or animation details. The record carries no URL or editable-context flag. Set `input.href` and `input.inInput` from host metadata when needed. Invalid lengths, paths that exceed scratch capacity, invalid UTF-8 and trailing bytes return `.None`.

The [browser interop test](dom_interop.cjs) uses the upstream JavaScript directly. With Node, Playwright, Chromium and the original Silk modules checkout alongside this repository, run the following at the repository root. Set `CHROMIUM` to override `/usr/bin/chromium`.

```sh
silk --root "$PWD" --backend=llvm -O3 -o build/loom-dom loom/dom_example.silk
node loom/dom_interop.cjs build/loom-dom ../modules/loom/modules/loom/dom/js/silk-ui-dom.js
```

This checks node identity through hydration, a Chromium click passed through the original Silk's event encoder and Silk's model loop, and a second batch applied by the original Silk's JavaScript. The fixture uses stdin and stdout to exercise the protocol without requiring a Wasm adapter.

### Retained ARIA and server markup

Use [loom.aria](aria.silk) for typed accessibility updates. A zero-initialized
`AriaValues` represents unset fields. Call
`next.changes(&before, id, &mut batch)` to emit only the changes. Explicit
false, mixed, and live off have separate values. `liveRegion` creates
a visually hidden, atomic region with a stable text node. Send text
updates to that node even when its initial message is empty.

`batch.classes(id, parts)` joins nonempty class fragments in order.
`batch.relation(id, name, targets)` accepts node IDs for
`aria-labelledby`, `aria-describedby`, `aria-controls` and
`aria-activedescendant`. `namedChanges` and `Look.changes` compare
borrowed lists of named attributes and style declarations. They remove
omitted values and keep the last assignment to each name. A style reset
restores custom declarations needed by the new look.

[Document](document.silk) retains box and text nodes across server renders.
Create it with `Document.make(allocator)`, apply plain DOM batches with
`doc.apply(&batch)`, and check the returned `loom.dom.Error`. On success
`doc.markup()` returns the current fragment, including runtime sheets and
state rules. The result borrows the document. Node references resolve at
render time using the target's explicit ID or a generated `silk-N`.
Use trusted styles and application-provided markup structure.

This backend covers the [ARIA and document property tests](aria_tests.silk).
It handles box and text tree edits, element names, named attributes,
ARIA, ordinary declarations, custom properties and runtime stylesheets.
Apply batches before template compression. Browser-only nodes and
unsupported mutations return `Invalid`. Processing stops at that point
and earlier mutations stay applied. The streaming `Html` API remains
independent and needs no retained document.

In the [button benchmark](aria_bench.silk), an unchanged update emitted
zero bytes. A pressed-state change emitted 31 bytes and took about
0.18 µs on Direct and 0.16 µs on LLVM. Rewriting all six fields used
175 bytes and took about 0.88 µs and 0.74 µs respectively. These Linux
x86-64 results use version39b at `-O3`, with process CPU medians across
31 samples of 4,096 updates, including wire encoding and application.
The benchmark excludes markup serialization.

```sh
mkdir -p build/loom
silk --root . --backend=llvm -O3 -o build/loom/aria-bench loom/aria_bench.silk
build/loom/aria-bench
```

### Repeated DOM subtrees

For a list of similar rows, keep one [Templates](dom_templates.silk) per page.
Create it with `Templates.make(allocator)` after hydration. Call
`templates.encode(&batch)` for each update and send `templates.bytes()`
on success. Each call reuses the output storage. Send updates in order,
since a clone may refer to a template defined in a previous update.
The result reports input mutations, definitions and copies. A failed call
leaves no output. Use a fresh encoder if you replace the page or lose a batch.

To split large renders, start a `usize` offset at zero. Call
`templates.encodePart(&batch, &mut offset, EARLY)` until the offset reaches
`batch.bytes().len`, sending each result before the next call. `EARLY`
limits each part to 4,096 input opcodes. A subtree crossing a boundary
keeps its ordinary mutations. Fully contained children remain eligible.

The second occurrence of a shape defines a template. Later occurrences
reuse it with new IDs and text. The page keeps up to 32 templates, each
with 4 to 4,096 box or text nodes in consecutive preorder. The encoder
checks exact structure, element names, classes, base styles, base custom
properties and listeners. Layout listeners, state styles, inputs, other
attributes and child reordering prevent a subtree from being copied.
Use the plain batch API for explicit templates. Mixing manual and automatic
template IDs in one stream is unsupported.

The [Chromium test](dom_template_tests.cjs) compares markup, node identity
by ID and listeners after each of 87 updates. It exercises whole batches,
split batches and split batches with automatic copies. The 350-row update
used 78,192 bytes plain, 18,521 bytes with discovery and 18,164 bytes with
an existing template. On this Linux x86-64 host with Silk version39b at
`-O3`, the [warm encoder](dom_template_bench.silk) took about 0.19 ms of
process CPU on Direct and 0.17 ms on LLVM. Each figure is the median of
five runs of 31 samples, eight encodes per sample. A separate Chromium
run took 7.7 ms plain and 3.8 ms with copies over 31 alternating pairs.
Browser timings cover only mutation application to a detached root.
They exclude encoding, layout and painting.

Run from the repository root with Chromium, Playwright and Node installed.

```sh
mkdir -p build/loom
silk --root . --backend=llvm -O3 -o build/loom/template-bench loom/dom_template_bench.silk
build/loom/template-bench
silk --root . --backend=llvm -O3 --cfg allocChecks -o build/loom/templates loom/dom_template_fixture.silk
node loom/dom_template_tests.cjs build/loom/templates
```

## Navigation

[loom.navigation](navigation.silk) models a screen by its path. `Stack.of(allocator, "/")` returns a result. Use `push`, `pop`, `popTo(key)`, `popToRoot`, `replace` and `reset` to update the stack. Paths are copied. `topKey()` identifies an entry, and `pop()` returns false at the root. An empty path represents a screen that leaves the previous URL active. `currentPath()` and `backPath()` return borrowed strings. `header(h, title, back)` renders a heading and an optional back link.

Given `var patterns: [3]str = { "/", "/guide/:slug", "/assets/*path" }`, `resolve(patterns, url)` returns the first matching index. A colon captures one segment and a final star captures a nonempty remainder. `param(pattern, url, "slug")` and `query(url, "lang")` return optional slices, preserving percent escapes and plus signs. Match against site paths starting at `/`. Do not use captured strings as filesystem paths without separate validation.

`stack.locate(url, patterns)` keeps the current screen on an exact URL match, pops to the most recent matching entry, opens a recognized new route, or ignores an unknown one. `isCurrent` ignores query, fragment and one trailing slash for page links, and compares fragments for anchor links. The `nav` component uses it to set `aria-current`.

For transitions, create the stack with `Stack.animated` and call `present(path, how)` with `Push`, `Modal`, `Sheet` or `Instant`. The host draws live screens from `firstDrawn()` to `depth()` and holds leaving content by key until settlement. `screen(i)` records presentation, settlement and the counts of covered, shown and intercepted back events. `closeRequest` applies Escape only to a sheet when `escape` is enabled. Both it and `back` accept an interception flag for screens that handle Back themselves. While `moving()`, schedule `settle(settleKey())` after 320 ms, capturing the key at scheduling time. Older callbacks cannot end a newer transition. The host owns the 280 ms animation. `withoutMotion()` settles immediately and disables future transitions.

[loom.navigation_slots](navigation_slots.silk) connects a stack to a typed child registry. Call `mountLive` between `registry.begin()` and `registry.reconcile()` after each stack change. Its props callback receives the borrowed path and a frame with the screen, hidden and inert flags. Every covered page stays mounted. Popping removes the live handle and its scoped load timer. Exit snapshots still belong to the host.

Use `subscribe` once per stack scope to register numbered settle, BrowserBack and sheet-close tokens. Bind location events separately, and call `syncLocation` after a path change to send the current path to the parent inbox. The [screen scenarios](navigation_tests.silk) show how to render the retained pages and handle replies. They use runtime messages, a virtual clock and hydrated HTML. Native input hit testing and animation drawing are separate checks.

## Control state

The browser handles the static widgets in a generated page. Silk components can also call the underlying model functions directly. These functions are independent of HTML and accept key names such as `ArrowDown` and a modifier bit mask, with zero meaning no modifiers.

- [loom.controls](controls.silk) handles bounded list selection, wrapping tab navigation, menu messages and focus return. Use `visibleRows(count, rowHeight, height, offset, overscan)` for the half-open interval of fixed-height rows that intersect a viewport plus overscan.
- [loom.numeric](numeric.silk) parses drafts before committing finite, range-checked numbers, handles numeric field and slider keys, snaps positions to steps, and edits packed RGBA channels. Numeric parsing follows the source's decimal grammar with ASCII whitespace, optional sign and scientific notation. Shift has bit value 1 for ten-step field edits.

## Child reconciliation

[loom.diff](diff.silk) is independent of page generation. Create a reusable state with `DiffState.make(allocator)`. For one parent, pass two sibling slices to `state.reconcile(old, next)`. Every `keyed(key, kind)` needs a unique key within its siblings. `plain(kind)` matches by unkeyed ordinal. A changed kind forces replacement. `textKey` computes Loom's UTF-8 FNV-1a key.

On success, `oldIndex(i)` maps each new slot to its original node or `NONE` for newly created nodes. Apply `operations()` in order. `Destroy` names an old slot, `Create` names a new slot, and `InsertBefore` places the child at `index` before the child at `before`, both in the new list. A `before` value of `NONE` appends. The plan borrows scratch storage until the next reconciliation.

The algorithm indexes keys lazily, then keeps a longest increasing subsequence of retained positions in place. The tests replay all 120 permutations of five siblings and check move counts against an independent quadratic algorithm. The [benchmark](bench.silk) measures 4,096 keyed siblings unchanged, rotated by one, and reversed. It reports the median of nine batches of 16 reconciliations with reusable storage and validates the node mappings and operation counts outside the timed interval.

## Nested components

[loom.instances](instances.silk) builds on the same reconciliation plan. A parent owns a `Children<A, P, M, O, Parent>` for each child contract. Here `A` is the child model, `P` its Copy props, `M` its local message, `O` its optional output's payload and `Parent` the parent's message. Models can own buffers or other child lists. The [tests](instances_tests.silk) show nested groups, a parent inbox and counters whose state survives reordering.

Create the list with `Children<…>.make(allocator, component)`. A `Component` supplies `init`, prop equality `same`, `propsChanged`, `update` and `view`. Each `Description` supplies a `loom.diff.Child` identity, props and an output mapping function. Provide unique keys within one list. The parent reconciles its descriptions when its state changes.

- `try children.reconcile(descriptions)` returns the number of structural mutations. Consume `operations()` after success and before the next reconciliation. New models initialize before old components are retired. If initialization fails, existing children remain mounted.
- `handle(index)` returns an optional handle for event routing. Keep it with its originating list. Reordering preserves handles, while unmounting invalidates them even if a slot is reused. `model(handle)` borrows the current child. Both operations take constant time.
- `send(handle, message)` updates that child and returns an optional mapped message. Call `sendTo(handle, message, inbox)` during a parent update to queue the result for the next update round. Replacing only the output mapper keeps the child view clean.
- `render(h)` writes every child into a fresh static or hydrating document. For retained subtrees, `renderChanged(index, h)` writes only a new, updated or changed-props child and returns whether it ran the view. A move alone leaves clean children untouched. Check the HTML builder's error before retaining a rendered result.

The optional allocation test checks that unmounted models free their owned buffers. It also checks that 200 one-position rotations of 128 keyed children, 400 recorded counter updates and the tree interactions described above allocate nothing after warmup. Run it from the repository root with a current compiler.

```sh
silk --root "$PWD" --cfg allocChecks -O3 -o build/loom-alloc loom/tests.silk
build/loom-alloc
```

### Mixing child contracts

Use [`Registry<Parent>`](registry.silk) for a single sibling order containing different child models, props, messages or output types. It uses the same key lookup, move plan and retained handles as `Children`. Registration gives each implementation its own kind. Changing the registration at a key remounts that child, even if both implementations use the same model type.

Bind each component once and retain its registration in the parent. For example, a parent with two counters and a label can build a batch like this. The mappers return the same parent message type.

```silk
var items = Registry<Action>.make(a)
var counters = try items.bind(counterComponent)
var labels = try items.bind(labelComponent)
try items.child(counters, .Some(1), firstProps, onCount)
try items.child(labels, .None, labelProps, onLabel)
try items.child(counters, .Some(2), secondProps, onCount)
try items.reconcile()
```

Pass `.Some(key)` for a keyed child or `.None` for unkeyed ordinal matching. Each successful `reconcile()` starts an empty pending batch. Call `begin()` to discard an unfinished batch or restart after a failed initialization. Previous models and mappers remain available on failure. Props, messages and outputs may own buffers. Keep any borrowed resources in props or models valid throughout their mounted lifetime.

Keep registrations and handles with their originating list. `model<Counter>(handle)` borrows a live model of that type. `send<Increment>(handle, message)` checks both the generation and message type before delivery. Stale handles and mismatched types return `.None`. Use `sendTo` to queue mapped outputs in a parent inbox. The regular `Children` implementation stays independent of the registry. The [allocation checks](instances_tests.silk) also cover 200 warmed rotations of 128 children with two contracts.

### Cross-instance event propagation

Use `registry.listen(registration, on, lift)` to attach a typed event callback to a component contract. The callback reads the child model and current props, then takes the same input, step and capture flag as [dispatch](dispatch.silk). Return a `Reply<Local>`. The `lift(handle, local)` callback wraps a local message as a parent action. Handle that action with `registry.send` or `registry.sendTo` in the parent update.

After reconciliation, use `try registry.own(handle, node)` for each physical event node in the child's subtree. This returns false for a stale handle or the missing-node sentinel. Release a removed node with `releaseNode(node)` or rebuild the mapping with `clearOwners()` when host IDs change. In the parent's event callback, forward each step before handling its own nodes.

```silk
if let .Some(reply) = root.children.route(ev, step, capture) { return reply }
```

Nested components repeat this step in their own registry. The host's physical path determines capture, target and bubble order, including overlays. All handlers see the same model snapshot. Stopping propagation or preventing the default works even without a message. The [tests](propagation_tests.silk) reproduce the upstream three-level event order and check that 200 warmed clicks allocate nothing.

### Inherited values

Keep one [`Shares`](shares.silk) table per provider. Construct it with `Shares.make(allocator, providerId)`, using a distinct ID for each provider lifetime. Use `try table.share(value)` to add or replace an owned value by type. It returns false for equal contents. Use `table.remove<Theme>()` to withdraw a value. Values follow [Loom property equality](props.silk) and must own their data.

Register a retained view with `registry.watch(registration, view)`. Its callback takes the model, props, a mutable `loom.shares.View` and the HTML builder. Calling `view.shared<Theme>()` borrows the nearest matching value and records the dependency, even on a miss. Pass ancestor tables nearest first to `try registry.renderShared(index, layers, html)`. An unchanged child skips rendering unless a value it read appeared, changed, disappeared or came from a different provider. A nearer provider shields readers from changes above it. [The tests](shares_tests.silk) exercise this lifecycle and replacement of owned strings.

### Per-instance subscriptions

Register `registry.subscribe(registration, collect, handle, lift)` once. The child callbacks receive the model and props before the usual subscription or event arguments. The same `lift(handle, message)` used for propagation can wrap a scheduled child action. A parent collects and forwards child subscriptions as follows.

```silk
fn subscriptions(root: &Root, subs: &mut Subscriptions) {
  root.children.subscriptions(subs)
}

fn handle(root: &Root, token: u64, ev: &Event) -> Option<Action> {
  if (ev.route.len != 0) return root.children.deliver(token, ev)
  return .None
}
```

Each nested registry consumes one handle from the route. Reconciliation preserves a retained child's timer phase across moves. Siblings can use identical timer names. The runtime retires bindings after unmount and coalesces delayed ticks. If the host already knows its dimensions, `Runtime.mountViewport(allocator, state, program, now, path, width, height)` sends an initial resize before location. [The scheduling tests](scheduling_tests.silk) cover timers, shortcuts, window broadcasts, navigation, ports, reordering and unmount.

The host still assigns physical event nodes and supplies ancestor tables.

## Scope and origin

Adapted from [Silk Loom at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom/modules), especially `loom/dom/src/html.silk`, `loom/src/ui.silk`, `loom/src/diff.silk`, `loom-components/src` and `loom-navigation/src`. The Silk builder serializes static views directly and can also produce a first DOM batch. The runtime supports one root model with typed or mixed nested children. Suspending fiber commands, automatic model migration and full command replay, complete tree property diffs, anchor placement, automatic screen mounting and transition drawing, the full JSPI and WebGPU canvas runtime, cross-platform window hosting beyond X11 and headless, full inspector protocol and remaining DevTools panels remain open. The browser widgets use native elements and require a host to forward their changes into the model. The component gallery checks the four upstream role and state snapshots. The native [Gallery, Todo, Counter and inspector scenes](examples/native/README.md#upstream-image-and-tree-comparisons) compare semantic trees and decoded RGBA channels with the upstream goldens.

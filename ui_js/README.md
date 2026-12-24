# JavaScript UI

This optional package connects [SilkJS](../silkjs/) to the retained [SilkUI tree](../silkui/). It runs scripts in a local Silk VM. [The window host](window/) integrates the same bridge with the desktop event loop.

Run from this directory.

```sh
silk run --target tests --backend=direct --cfg allocChecks
silk run --target tests --backend=llvm -O3 --cfg allocChecks
silk run --target realm-tests --backend=direct -O3
silk run --target realm-tests --backend=llvm -O3
silk run --target dom-tests --backend=direct -O3
silk run --target dom-tests --backend=llvm -O3
silk run --target global-tests --backend=direct -O3
silk run --target markup-tests --backend=direct
silk run --target markup-tests --backend=llvm
silk run --target legacy-tests --backend=direct
(cd workers && silk run --backend=direct -O3)
silk run --target demo --backend=direct -O3
silk run --target demo --backend=llvm -O3
```

[The headless demo](demo.silk) loads [the original counter app](examples/demo.js), builds its 1,000-dot tree, computes a 1040 × 720 frame, delivers a click and runs the next animation frame. It checks the resulting text and prints `CLICKED`. This is a script and layout test. Use the window package to draw the app.

## Script interface

```js
import { createBox, createText, mount } from "@silkui/core";

const label = createText("Click me");
const button = createBox({ width: 140, height: 48 }, label);
button.tabIndex = 0;
button.look("hover").set({ backgroundColor: "skyblue" });
let clicks = 0;
button.addEventListener("click", () => { label.data = "Clicked " + ++clicks; });
mount(createBox({ width: 400, height: 300 }, button));
```

The [core module](core.js) provides element and text construction, DOM child lists and mutation, attributes, class lists, explicit focus and capture, inline and state styles, adopted stylesheets, selectors, computed style, geometry, scrolling, hit testing, resize and intersection callbacks, ranges and document selection. Handlers receive capture, target and bubble phases. The dispatcher takes a path snapshot, supports listener removal during delivery, and honors once, passive, stop and prevention flags.

The [prelude](prelude.js) also supports raw numeric `__ui` calls, animation frames, one-shot and interval timers, microtasks and constructible promises with asynchronous resolution, rejection and chaining. The clock starts at zero. Pass nondecreasing milliseconds to `advance`. Frame callbacks scheduled inside another frame wait until the next turn. Script exceptions reach the host as runtime errors.

## Silk host

1. Call `ui.compile(a, source)` to create the VM with entry module zero, the prelude and the core package. Register additional modules with `ui.addSource(a, &mut vm.program, name, source)` before running it. For a minimal raw host, append application code to the buffer returned by `ui.prelude(a)` and compile a single module using SilkJS.
2. Create `Bridge.new(a)` and call `bridge.run(&mut vm)`. Use `bridge.apply(&vm, &mut tree, styles, &metrics)` for the first batch. Provide a fresh tree and one `silkui.InlineStyles` per node slot. Core node IDs start at one. Failures report the first failed operation and leave prior operations applied.
3. Save `bridge.len()` before each script turn. Use `ui.sendEvent(&mut bridge, &mut vm, &runtime, record)` while a SilkUI runtime record's payload remains live. Feed the returned prevention decision into the default action. Avoid delivering the previewed event twice. For synthetic events use `ui.dispatch(&mut bridge, &mut vm, kind, target, x, y)`, with the numeric event kind from `ui.kindCode`.
4. Call `ui.advance(&mut bridge, &mut vm, milliseconds)` on a frame. Its result and `ui.pending(&mut vm)` report whether jobs, timers or frame callbacks remain. Call `advance` on layout changes or when `bridge.observersPending()` is true to deliver observer entries. A custom native provider can forward UI calls to `bridge.native(vm, args)` and pass itself to the same event functions. In that case run `ui.flush` after the initial `vm.runWith` for pending jobs.
5. Apply only the new operations with `bridge.applyFrom(&vm, &mut tree, styles, &metrics, savedLength)`. The log is append-only until a new run. `touched(i)` returns a record's node ID. `attributeValue` searches the log backwards, respecting aliases and removals. For state changes, `restyle` updates the tree and `cascade` also exposes the selected node's declarations for painting. Use `hasSheets` to decide whether selector dependencies require a wider refresh.

Use `compileRealm(a, name, source)` to run a browser application with SilkJS promises, typed arrays, collections, internationalization and asynchronous functions. Register dependencies with `addSource` before calling `Bridge.run`. The full realm loads web and clipboard constructors on demand. The default headless clipboard is local to the realm. A platform host can supply clipboard methods on `__ui`. Full and compact realms share their mutation log format. Keep using `compile` when the smaller prelude suffices.

For window and document globals, call `ui.addDom(a, &mut vm)` before running a realm that imports `@silkui/core/globals`. The module mounts the document element and body. To shape text for headless geometry reads, pass an owned font buffer to `bridge.setLayoutFont`. For your own retained tree call `bridge.measureText` before laying it out. After applying an input mutation batch, call `bridge.applySelections(tree, runtime, savedLength)` to reflect script-driven UTF-16 selections in the native editor. Call `ui.takeException` to consume an uncaught script exception before the next callback.

[Application workers](workers/lib.silk) schedule native exports and PNG/image codecs on a supplied pool. The UI thread takes completed results after its wake signal. The optional GPU module can queue commands for an independently driven service. Return each response to the originating host with `answerGpu`.

`writeEntry` compiles an ES module entry without executing its top-level code. Use `loadEntry` only with trusted engine-produced bytes and the corresponding source. A changed engine build, changed path, or truncated image falls back to compilation. The host supplies dependencies at launch. The checksum catches corruption and cannot establish the provenance of an image.

`Watchdog.run` and `Watchdog.call` provide optional VM polling, a clonable break signal and up to 64 recent long-task samples. Set `SILK_UI_JS_HARD_LIMIT_MS` to apply a time limit. A host should additionally bound any native callbacks it supplies. When rebuilding the app, call `Bridge.unload` while the old VM is still available, then run the new VM.

The VM owns the interned text. String byte buffers are independent of the growing VM tables. Keep the same VM and bytecode alive while the tree or style storage references those strings. Release the tree before replacing the VM. For long-running hosts, the unsafe method `bridge.collect(&mut vm, extra)` traces recorded values and node handles between script turns. Pass all other host-held VM values in `extra`, including owners of borrowed strings. The mutation log still grows. Use trusted scripts. Its instruction limit excludes native work and cannot provide isolation.

## Stylesheets, markup and clipboard

Set `bridge.stylesheetCompiler = true` to enable `__ui.compileStyleSheet(text)` and compile replacements for native styling. The default keeps source-based CSSOM editing available and accepts validated bytes through `sheet.replaceCompiled(bytes)`. A rejected replacement leaves the adopted sheet intact. Changing `adoptedStyleSheets` by index, array methods or length invalidates the connected tree. The array retains its identity across assignments. `CSSStyleSheet.fromCompiled` accepts a byte view and copies the active span. Use `updateStyleSheet(id, compiled)` for imports, or pass `null` to remove one. An update keeps the original position of the import.

Imports precede connected `style` elements in tree order. The root's adopted sheets come last, including duplicates. Mutations to style elements apply at the next microtask checkpoint. With `@silkui/core/globals` installed, `document.adoptedStyleSheets` forwards to `document.documentElement`. The [upstream replay](node/stylesheet-tests.mjs) exercises the five original sheet protocol tests. Run `node ui_js/node/stylesheet-tests.mjs ../modules` from the checkout root. The markup, Node and web tests also check actual rendered widths.

For a custom host, create one `ui.Markup.make(a)` per tree. After applying each mutation batch call `markup.sync(&bridge, &vm, &mut tree, start)` before layout, using the same starting offset as `bridge.applyFrom`. Drain `markup.nextImage()` for image loads, or set `externalImages` when a separate adapter handles them. Call `attach` before painting and `detach` immediately afterward to borrow rendered SVG tiles. The desktop window host handles these steps automatically.

A browser realm created by `ui.compileRealm` supports cancellable clipboard events. Start an editor command with `runtime.beginClipboard`, send each queued record through `ui.sendClipboardEvent`, and pass prevention back to `runtime.finishClipboard`. Repeat while `runtime.clipboardPending()` is true. Read requests identify the focused field for `runtime.beginPaste`. Prevented copy and cut events publish the listener's selected formats in `bridge.web.clipboard`. See [the executable examples](markup_tests.silk) for the phase order and the accessibility snapshot API.

## Regression coverage and limits

[Script tests](script_tests.silk) use the upstream [fixtures](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/tests/fixtures) in [examples](examples/). They exercise the raw and core counters, selectors, computed style, geometry across three observer frames, document selection with prevented selection start, and the terminal textarea with real SilkUI key and text records. [Call conversion tests](main.silk) cover roles, input marks and atoms, binary text, mouse bits, listener codes and the Silk compiled sheet format. Run `python3 embed.py` after editing the JS sources to refresh [the embedded strings](scripts.silk).

See the [benchmarks](bench/) for retained layout, real animation frames, React workloads and Linux process measurements. Separate packages cover [Node](node/), [Canvas 2D](canvas/), [GPU](gpu/), [browser hosting](web/) and [framework bundles](packages/).

The [realm tests](realm_tests.silk) use the upstream [can I use fixture](examples/caniuse.js) unchanged. All 151 checks compare actual support with the published answers, including features the upstream UI runtime deliberately omits.

The [DOM tests](dom_tests.silk) replay original HTML and contenteditable fixtures, the upstream React default stylesheet, keyboard activation, modal focus, label forwarding, passive listener registration and native input editing. The [global tests](global_tests.silk) include Markdown and native host queues.

[CSSOM scrolling](scroll.silk) plans each nested reveal in native layout coordinates, including border widths, padding, scroll margins, snap positions, writing mode and direction. The script host advances smooth requests on frame callbacks. It preserves unspecified axes for `scrollTo` and `scrollBy`. The [scroll options fixture](examples/scroll-options.js) checks interrupted animation, an oversized target inside a nested scrollport, and the difference between layout offsets and client coordinates.

With a layout font, [text geometry](text_geometry.silk) retains the measured paragraphs for the current layout. DOM range and caret offsets stay in UTF-16 while native clusters use UTF-8 byte offsets. [Hit testing](hit_geometry.silk) follows stacking order and maps points back into transformed boxes and clipped ancestors. The [range fixture](examples/range-geometry.js) checks variable advances, collapsed ranges, surrogate pairs, transformed caret queries, edits and overlapping boxes. The headless host measures at viewport width. Applications requiring paragraph reflow at a specific column width can use [the text range API](../silkui/text_range.silk) with their own paragraph.

Import `@silkui/core/globals` to install `MutationObserver` on a document. The class also exports directly from `@silkui/core`. Registrations live on their target nodes. Text, attribute and child mutations walk ancestors only if someone requested that type in a subtree. The [mutation fixture](examples/mutations.js) exercises microtask delivery, old values, filters, duplicate targets, callbacks that mutate the tree, fragments and deep cloning. The bare compatibility realm keeps its published globals unchanged.

The [observer bridge](observations.silk) tracks layout revisions in Silk. Unchanged frames skip layout and JS allocation. Intersection callbacks report threshold crossings after applying ancestor transforms, root margins and scroll margins. Resize callbacks use the untransformed content, border or device-pixel box. [Observer options](examples/observer-options.js) covers nested transforms, scroll clipping, option validation, wrapper targets and disconnects.

[Selection tests](examples/selection-live.js) cover backward and discontiguous selections, live range identity, editing boundaries and canceled presses. A host supplying `selection`, `geometry`, `selectionText` and `setSelection` can expose the visual stretches in its own layout order. The [desktop adapter](window/document.silk) synchronizes text endpoints and draws highlights from the retained paragraphs. See [the window checks](window/document_tests.silk) for an emoji selection, clearing the highlight without reflow, pointer dragging and preventing a selection.

The [live range fixture](examples/ranges.js) checks how edits, moves and splits affect ranges. The adapter tracks endpoints on the relevant nodes. One-shot geometry queries skip registration. Run `node ui_js/node/range-tests.mjs ../modules` at the repository root to compare with the upstream Chromium fixture across 372 pairs of boundary points. Use `node ui_js/bench/ranges.mjs` to measure endpoint maintenance for 512 simultaneous ranges, or pass a different path to the core JS module to measure the same operations there.

The [form rules](web/browser/forms.mjs) load when a control needs validation. They are shared by SilkJS, Node and the browser host. Use `ui.compileRealm` for date and URL support in SilkJS. The [form fixture](examples/forms.js) exercises multiple email values, numeric and temporal steps, external form controls, disabled fieldsets, radio groups and invalid events. The native editor honors changes to `readonly` while a field remains focused. The [controls fixture](examples/form-controls.js) covers typed constructors, reset to parsed defaults, named form controls, checkbox and radio state, keyboard selection, file values, and cancellable submission. Applications handle submission and persistence. The host can provide `__ui.submitForm(form, data)` to receive successful submissions.

The [fragment parser](web/browser/html.mjs) omits scripts and styles in parsed markup. The [editing adapter](web/browser/editing.mjs) implements rich and plaintext editing, composition, paste, undo and redo, list and block formatting, links, selections and command queries. SilkJS and Node load both factories on demand. Use `ui.compileRealm` for editing commands. The [embedded fixture](examples/commands.js) checks history, formatting and event delivery through SilkJS.

Run the original command tests and WPT editing matrix from the repository root with Node 24 and a sibling checkout of modules.

```sh
node ui_js/node/editing-tests.mjs ../modules --commands
node ui_js/node/editing-tests.mjs ../modules
```

The [matrix runner](node/editing-tests.mjs) uses upstream's computed-style fixture. It reports known failures, improvements and new failures separately. Among 6,980 cases, 1,330 remain known differences and 26 improve on upstream. Layout-sensitive editing can differ on rendered pages. See the [editing license](web/browser/EDITING-LICENSE.md).

File validation and automatic tree-wide style invalidation for every mutation remain incomplete. Selector snapshots support up to 64 ancestor levels, 1,088 peer elements and 1,023 attribute entries. The selector syntax guard and related-pseudo traversal are partial. CSSOM declaration and sheet edits use bounded scratch storage. Computed values cover selected conversions. Layout reads cache geometry per log revision and viewport. The first client or offset query can upgrade a cached rectangle list to detailed metrics. Unshaped text uses a proportional fallback for range and caret positions. Intersection calculations use axis-aligned envelopes and rectangular clipping. Arbitrary clip paths and occlusion tracking remain unsupported. Script-side inline updates should use `style.set` or `setProperty`. Timer delay and job ordering are driven by host turns. Performance parity with the original JS engine remains unverified.

The [restyle benchmark](bench/README.md#restyle-and-feed) exercises the Node bridge on a real Tailwind application page. The bridge handles up to 512 matched declarations per node, caches decoded VCS selectors and ancestor font sizes within a pass, and skips style matching for plain text and scroll-only updates. `Bridge.applyFromTracked` and `Bridge.restyleTracked` optionally record a hash of the declarations applied to each visited node. Ordinary updates leave tracing disabled.

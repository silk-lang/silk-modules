# Loom for Vel

Use [Loom's static web backend](mod.vel) to generate HTML pages or fragments from ordinary Vel view functions. A generated page works with browser-native navigation, disclosure widgets, and form controls. The renderer runs on the build machine, with no browser script or Wasm runtime required.

For a stateful application, [loom.runtime](runtime.vel) runs a typed model and message loop. [loom.dispatch](dispatch.vel) connects it to event paths supplied by a host.

From the checkout root, run the [example](example.vel) and [tests](tests.vel) with Vel on PATH.

```sh
vel task example > example.html
vel task check loom both
vel task bench loom both
```

## Building a view

```vel
import loom { Html }
import loom.components as ui
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn view(h: &mut Html, name: str) {
  h.open("main");
  h.className("loom-container");
  h.heading(1, "title", name);
  ui.card(h);
  ui.paragraph(h, "Build once and serve the HTML.");
  h.link("#title", "Back to top");
  h.close();
  h.close();
}

fn main() -> i32 {
  system := SystemAllocator.new();
  h := Html.make(AllocRef.from(&mut system));
  h.useTheme();
  h.beginPage("First page", "A static Loom page", "");
  view(&mut h, "Vel & Loom");
  if (!h.finish()) return 1;
  io.println(h.markup());
  return 0;
}
```

Every `open`, `row`, `column`, and `box` takes one `close`, including void elements such as `img`. Set attributes and style immediately after opening a node. Writing text or opening a child seals the start tag. Leaf helpers close their own tags. The first failure sticks in `h.error()`, including allocation failures, invalid names, invalid URLs, and incomplete nesting. `finish()` checks the stack and ends the document. `markup()` borrows the document's UTF-8 bytes and stays empty until a successful finish. Keep the allocator alive through the lifetime of the document.

To render a fragment, omit `beginPage`. For a page, supply a title, an optional description and the href of a trusted CSS file, using empty strings to omit the latter two. `beginPageLang(lang, title, description, sheet)` overrides the default English language. Pages include a small reset and responsive row/column rules. Calling `useTheme()` beforehand adds the light and dark [component styles](theme.vel) in the CSS layer `loom`. Unlayered site styles take precedence. Set `h.setBase("/project")` before starting a document to prefix links and assets starting with a slash. Relative links, external addresses, and fragments stay unchanged.

| Purpose | Methods |
| --- | --- |
| Content | `text`, `number`, `element(tag, value)`, `heading(level, id, title)`, `link(href, title)`, `image(src, alt)`, `codeBlock(language, source)` |
| Identity and attributes | `className`, `elementId`, `href`, `testId`, `attr(name, value)`, `attrNumber(name, value)` |
| Accessibility | `accessRole`, `label`, `checked`, `expanded`, `selected` |
| Layout | `gap`, `padding`, `fontSize`, `width`, `height` in integer CSS pixels and `grow` as a flex factor |
| [Components](components.vel) with children | `card`, `stack`, `layer`, `scrollView`, `disclosure`, `buttonBox`, `dialog`, `popover` |
| Components without children | `nav`, `actionLink`, `note`, `spacer`, `divider`, `caption`, `paragraph`, `textField`, `textArea`, `checkbox`, `select`, `toggle`, `button`, `dialogButton`, `popoverButton`, `slider`, `numberField`, `colorField` |

Text and attribute values are HTML-escaped. [Allowed names](names.vel) include semantic HTML, tables, code, and a subset of inline SVG. Use `className` repeatedly to combine classes. Other duplicate attributes fail. Raw HTML, scripts, event handlers and arbitrary style attributes are unavailable. URLs accept relative addresses and HTTP(S), plus mailto and tel for links. SVG use references must be local fragments. Supply tag names, attributes, and design values from trusted view code. The API does not sanitize arbitrary documents or enforce every HTML content model. [Markdown](../markdown/) can render escaped content into the same builder.

Use `popoverButton` with a `popover` of the same ID, or `dialogButton` with a `dialog`. The latter requires a browser with declarative command support. Buttons support primary, secondary, danger and ghost tones. Plain buttons expose a `data-loom-action` for a host listener. `toggle` is a labeled checkbox with switch semantics. Numeric controls accept a `Range` with decimal strings for min, max and step, including an empty string for browser defaults. `openCode(language)` opens both `pre` and `code` for custom highlighting and requires two closes.

## Running a model

[The routing and timer tests](runtime_tests.vel) show a complete `Program<Pages, Message>`. Mount a program with `Runtime<Pages, Message>.mount(allocator, initial, app, nowNs, "/about")`. Mount collects subscriptions, delivers the initial location and settles all updates. Inspect the result with `model()` or `path()`. Use `render(&mut html)` to run the program's view inside a fresh document or fragment.

* `subscriptions` describes current bindings with `listen(kind, token)`, `shortcut(key, modifiers, token)` and `every(key, periodNs, token)`. An application chooses each numeric token. The runtime rebuilds bindings after each update round and reuses their storage. Duplicate active timer keys fail. A zero period disables the timer.
* `handle(model, token, event)` may return a message per matching binding. All handlers for an event see the same model. Copy any event data needed after delivery. Broadcasts include resize, backing scale, appearance, window focus, close requests, menu actions, file drag, animation frames and location.
* `update` mutates the model and can queue further messages or request navigation through its inbox. The last location request in a round wins. The runtime processes replies in FIFO rounds. The cascade limit clears excess work after 100 rounds and returns an error. Recreate the runtime after an allocation or subscription error.
* Hosts call `send`, `navigate`, `keyDown` and `deliver` for synchronous delivery. These return the number of messages processed. Use `post` and `settle` to batch messages. Use `wants` to check subscription demand. Drive `advance(nowNs)` with a monotonic clock and schedule wakeups using `nextDeadline()`. Timers preserve their phase across unrelated updates. A delayed wakeup coalesces missed periods in constant time per binding.

[Event dispatch](dispatch.vel) takes a root-to-target path from [SilkUI](../silkui/) or an equivalent host. The callback receives the model, input, propagation step and a capture flag. Target capture precedes target regular handlers. A reply can post a message, stop propagation or prevent the default action. Unhandled shortcuts skip repeats and unmodified printable keys in inputs. Pass the nearest link's URL as `href` to handle unmodified primary clicks on root-relative links. Use `latest(inputs, index)` to coalesce consecutive moves or scrolls to the same target before dispatch.

[Retained rows](virtual_list.vel) preserve mounted IDs across list edits. On a revision or count change, pass the previous mounted rows, new count and an index-to-key function to `Retained.wanted`. The rows must have unique IDs and keys, in increasing index order. On success, feed `before()` and `after()` into `silkui.virtual_list.VirtualList.remap`. A bounded neighborhood search handles small edits. Larger moves and removals share a single pass over the new keys.

## Navigation

[loom.navigation](navigation.vel) models a screen by its path. `Stack.of(allocator, "/")` returns a result. Use `push`, `pop`, `popTo(key)`, `popToRoot`, `replace` and `reset` to update the stack. Paths are copied. `topKey()` identifies an entry, and `pop()` returns false at the root. An empty path represents a screen that leaves the previous URL active. `currentPath()` and `backPath()` return borrowed strings. `header(h, title, back)` renders a heading and an optional back link.

Given `patterns: [3]str = { "/", "/guide/:slug", "/assets/*path" };`, `resolve(patterns, url)` returns the first matching index. A colon captures one segment and a final star captures a nonempty remainder. `param(pattern, url, "slug")` and `query(url, "lang")` return optional slices, preserving percent escapes and plus signs. Match against site paths starting at `/`. Do not use captured strings as filesystem paths without separate validation.

`stack.locate(url, patterns)` keeps the current screen on an exact URL match, pops to the most recent matching entry, opens a recognized new route, or ignores an unknown one. `isCurrent` ignores query, fragment and one trailing slash for page links, and compares fragments for anchor links. The `nav` component uses it to set `aria-current`.

For transitions, create the stack with `Stack.animated` and call `present(path, how)` with `Push`, `Modal`, `Sheet` or `Instant`. The host draws live screens from `firstDrawn()` to `depth()` and holds leaving content by key until settlement. `screen(i)` records presentation, settlement and the counts of covered, shown and intercepted back events. `closeRequest` applies Escape only to a sheet when `escape` is enabled. Both it and `back` accept an interception flag for screens that handle Back themselves. While `moving()`, schedule `settle(settleKey())` after 320 ms, capturing the key at scheduling time. Older callbacks cannot end a newer transition. The host owns the 280 ms animation. `withoutMotion()` settles immediately and disables future transitions.

## Control state

The browser handles the static widgets in a generated page. Vel components can also call the underlying model functions directly. These functions are independent of HTML and accept key names such as `ArrowDown` and a modifier bit mask, with zero meaning no modifiers.

- [loom.controls](controls.vel) handles bounded list selection, wrapping tab navigation, menu messages and focus return. Use `visibleRows(count, rowHeight, height, offset, overscan)` for the half-open interval of fixed-height rows that intersect a viewport plus overscan.
- [loom.numeric](numeric.vel) parses drafts before committing finite, range-checked numbers, handles numeric field and slider keys, snaps positions to steps, and edits packed RGBA channels. Numeric parsing follows the source's decimal grammar with ASCII whitespace, optional sign and scientific notation. Shift has bit value 1 for ten-step field edits.

## Child reconciliation

[loom.diff](diff.vel) is independent of page generation. Create a reusable state with `DiffState.make(allocator)`. For one parent, pass two sibling slices to `state.reconcile(old, next)`. Every `keyed(key, kind)` needs a unique key within its siblings. `plain(kind)` matches by unkeyed ordinal. A changed kind forces replacement. `textKey` computes Loom's UTF-8 FNV-1a key.

On success, `oldIndex(i)` maps each new slot to its original node or `NONE` for newly created nodes. Apply `operations()` in order. `Destroy` names an old slot, `Create` names a new slot, and `InsertBefore` places the child at `index` before the child at `before`, both in the new list. A `before` value of `NONE` appends. The plan borrows scratch storage until the next reconciliation.

The algorithm indexes keys lazily, then keeps a longest increasing subsequence of retained positions in place. The tests replay all 120 permutations of five siblings and check move counts against an independent quadratic algorithm. The [benchmark](bench.vel) measures 4,096 keyed siblings unchanged, rotated by one, and reversed. It reports the median of nine batches of 16 reconciliations with reusable storage and validates the node mappings and operation counts outside the timed interval.

## Scope and origin

Adapted from [Silk Loom at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/loom/modules), especially `loom/dom/src/html.silk`, `loom/src/ui.silk`, `loom/src/diff.silk`, `loom-components/src` and `loom-navigation/src`. The Vel builder serializes a static view directly. The runtime supports a single root model. Nested component instances, fiber commands, ports, service injection, persistent state and journal replay, complete tree property diffs, anchor placement, automatic screen mounting and transition drawing, the live DOM and hydration protocols, native window hosting, inspector, DevTools and Ghostty integrations remain open. The browser widgets use native elements and require a host to forward their changes into the model. The docs demo gallery and full Loom Components visual and accessibility fixtures have yet to be ported.

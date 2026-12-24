# Linux AT-SPI service for AccessKit

This package adapts [the original Silk AccessKit Unix](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/accesskit/unix) to Silk. See the [AccessKit authors](../AUTHORS), [MIT](../LICENSE-MIT) and [Apache](../LICENSE-APACHE) licenses. AT-SPI constants follow the upstream mapping based on atspi-common by the Odilia contributors.

Add `accesskit_unix = { path = "../accesskit/unix" }` to a neighboring package's dependencies. The service uses [AccessKit](../README.md) and [D-Bus](../../dbus/README.md) directly. It needs no graphical display. A session bus with the AT-SPI launcher and desktop registry is required for live publication.

## Integration

* Use `accessibilityEnabled` to check desktop preferences and `accessibilityBusAddress` to discover the bus. Both honor a nonempty `AT_SPI_BUS_ADDRESS`. Pass an absolute monotonic deadline from `dbus.deadlineAfterMs` through startup to bound blocking calls.
* [App.connect](adapter.silk) registers the application with the desktop via Socket.Embed. Publish each window with `addWindow` using an application-assigned u32 ID, full tree update, focus flag and outer and inner screen rectangles. Use `updateWindow` for subsequent deltas, `setWindowFocused` and `setWindowBounds` for host changes, and `removeWindow` at teardown. As upstream, `setWindowBounds` only records the new bounds and emits no event.
* Poll `app.descriptor()` for reads and for writes while `app.bus.hasPendingOutput()`. Call `app.pump()` to handle requests and flush replies without blocking. Drain `app.takeRequests()` and apply each `WindowRequest.get()` to its window before dropping the request. Text is owned by the queue entry. Publish the resulting toolkit changes normally.
* For a custom transport use [AppState](model.silk), [handle](server.silk) and [signalOf](payload.silk). Keep the incoming packet and output writer alive until the response is encoded. Drain and clear the state event queue after each update.
* [silkui_atspi](ui) is a separate opt-in adapter for one SilkUI window. Call `Session.connect`, `publish` after layout and `pump` on readiness. Actions pass through the generation checks in `uiAccessBridge` and produce normal runtime records. [The example](ui/smoke.silk) exercises a real cross-connection click and a subsequent frame update.

## Design

Each window keeps two consumer trees. The live tree answers D-Bus calls. A shadow tree holds the state before the latest update. `updateWindow` applies the update to the live tree, then derives events by comparing the old and new state of only the nodes in the consumer delta, as upstream's event collector does. Finally it applies a copy of the update to the shadow tree. Replies are computed on demand from the live tree. Nothing is cached per node.

The package is organized like upstream: [node.silk](node.silk) holds states, interfaces, names and geometry, [text.silk](text.silk) maps AT-SPI offsets, granularities and attributes onto the consumer's text positions and ranges, [model.silk](model.silk) holds windows and event collection, [payload.silk](payload.silk) holds cache items and signals, and [server.silk](server.silk) answers method calls.

## Coverage

The service implements every interface that upstream does: Accessible, Action, Application, Cache, Component, Document, EditableText, Hyperlink, Image, Selection, Text, Value, Properties, Introspectable and Peer. Replies, error names and error texts follow upstream's server. Events follow upstream's collector: cache additions and removals, children changes, focus, state, property, bounds, selection, text insertion and deletion, caret moves, live region announcements, document load and window activation. Text offsets use Unicode scalar indices across runs. Text geometry depends on the metrics supplied by the toolkit. The host decides which action requests it can fulfill.

## Differences from upstream

* Method arguments are checked against the expected signature. A mismatch returns InvalidArgs. Upstream reads arguments without checking the signature first.
* When the host has not called `setToolkit`, the application reports the toolkit name and version from the first window's tree. Upstream reports empty strings.
* Text also answers `GetCharacterAtOffset`, which upstream does not.
* Text navigation uses the consumer's positions and ranges, so it shares the consumer's differences from upstream. For example, a text run without character lengths counts Unicode scalars, and a range whose character metrics are shorter than its run has no bounds instead of trapping.
* An update that grafts a subtree reports the focused node of the parent tree as upstream does. The raw focused node used for the focusable state is tracked per window.

## Performance

The bench target times one label change in a window of 10,001 nodes, median of 15 runs, with `-O3`. The consumer update alone takes about 0.3 us. A full adapter update, including event collection, takes about 1.2 us with the LLVM backend and about 2 us with the direct backend. The original Silk's adapter takes about 1.1 us for the same change. With 100,001 nodes the adapter update takes about 1.8 us, so the cost follows the size of the change, not the size of the tree.

Both consumer trees update incrementally, so keeping the shadow tree costs a second update of the changed nodes and a copy of the update. Upstream does the same: its consumer keeps the state before the update and copies the changed nodes into it afterwards.

## Verification

Run the offline checks and two opt-in live tests from this directory. The private sessions isolate registry activity from desktop applications.

```sh
for b in direct llvm; do
  silk run --target tests --backend=$b --cfg allocChecks -O3
  for d in . ui; do
    (cd "$d" && env -u AT_SPI_BUS_ADDRESS XDG_CACHE_HOME="$(mktemp -d)" dbus-run-session -- silk run --target smoke --backend=$b --cfg allocChecks -O3)
  done
done
```

[Model tests](tests.silk) and [server checks](server_tests.silk) port every upstream test and also exercise generated event signatures, paths, malformed requests, multibyte text, text attributes, hit testing, introspection, copied action data and no-reply behavior. Run `silk build --target bench -O3` and `.silk-cache/out/bench` for the timing above. [The live service test](smoke.silk) connects a second independent D-Bus client to read the cache and invoke a button.

The [SilkUI example](ui/smoke.silk) also supports external activation. From `ui/` run `silk run --target smoke -- --live` in a desktop session with AT-SPI enabled. The application publishes an Inbox heading, a Save draft button and a text input containing hello. Activate Save draft through the accessibility bus within 30 seconds. The button changes to Saved for one second before the program exits. Without the argument a second private bus connection activates the same button automatically.

To exercise the external client path on an isolated desktop bus, first build the target in `ui/` using `silk build --target smoke`, then run `sh check-live.sh`. This uses the system `dbus-send` tool. [The script](ui/check-live.sh) discovers the application through the registry, reads the button's name, invokes its action and verifies the updated name independently of Silk's D-Bus client.

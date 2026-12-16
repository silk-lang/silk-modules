# Linux AT-SPI service for AccessKit

This package adapts [Silk AccessKit Unix](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/accesskit/unix) to Vel. See the [AccessKit authors](../AUTHORS), [MIT](../LICENSE-MIT) and [Apache](../LICENSE-APACHE) licenses. AT-SPI constants follow the upstream mapping based on atspi-common by the Odilia contributors.

Add `accesskit_unix = { path = "../accesskit/unix" }` to a neighboring package's dependencies. The service uses [AccessKit](../README.md) and [D-Bus](../../dbus/README.md) directly. It needs no graphical display. A session bus with the AT-SPI launcher and desktop registry is required for live publication.

## Integration

* Use `accessibilityEnabled` to check desktop preferences and `accessibilityBusAddress` to discover the bus. Both honor a nonempty `AT_SPI_BUS_ADDRESS`. Pass an absolute monotonic deadline from `dbus.deadlineAfterMs` through startup to bound blocking calls.
* [App.connect](adapter.vel) registers the application with the desktop via Socket.Embed. Publish each window with `addWindow` using an application-assigned u32 ID, full tree update, focus flag and outer and inner screen rectangles. Use `updateWindow` for subsequent deltas, `setWindowFocused` and `setWindowBounds` for host changes, and `removeWindow` at teardown.
* Poll `app.descriptor()` for reads and for writes while `app.bus.hasPendingOutput()`. Call `app.pump()` to handle requests and flush replies without blocking. Drain `app.takeRequests()` and apply each `WindowRequest.get()` to its window before dropping the request. Text is owned by the queue entry. Publish the resulting toolkit changes normally.
* For a custom transport use [AppState](model.vel), [handle](server.vel) and [signalOf](payload.vel). Keep the incoming packet and output writer alive until the response is encoded. Drain and clear the state event queue after each update.
* [silkui_atspi](ui) is a separate opt-in adapter for one SilkUI window. Call `Session.connect`, `publish` after layout and `pump` on readiness. Actions pass through the generation checks in `uiAccessBridge` and produce normal runtime records. [The example](ui/smoke.vel) exercises a real cross-connection click and a subsequent frame update.

## Coverage and limits

The service implements accessible navigation, state and role mapping, relations, cache snapshots and diffs, properties, component geometry, focus, clicks, numeric values, text and selection queries, replacing editable text, document attributes, images and hyperlinks. It emits window, focus, bounds, property, state, selection, text and live region events. Text offsets use Unicode scalar indices across runs. Unsupported operations return D-Bus errors. The host decides which action requests it can fulfill.

Rich text formatting, exact word and sentence segmentation, substring scrolling, full introspection XML, event subscription filtering, subtree grafting and automatic runtime activation on preference changes remain open. Text geometry depends on the metrics supplied by the toolkit. Updating a window reuses view storage but still traverses its tree. Comparative performance against Silk has yet to be measured.

## Verification

Run the offline checks and two opt-in live tests from this directory. The private sessions isolate registry activity from desktop applications.

```sh
for b in direct llvm; do
  vel run --target tests --backend=$b --cfg allocChecks -O3
  for d in . ui; do
    (cd "$d" && env -u AT_SPI_BUS_ADDRESS XDG_CACHE_HOME="$(mktemp -d)" dbus-run-session -- vel run --target smoke --backend=$b --cfg allocChecks -O3)
  done
done
```

[Model tests](tests.vel) and [server checks](server_tests.vel) adapt the upstream suites and exercise generated event signatures, paths, malformed requests, multibyte text, copied action data and no-reply behavior. [The live service test](smoke.vel) connects a second independent D-Bus client to read the cache and invoke a button.

The [SilkUI example](ui/smoke.vel) also supports external activation. From `ui/` run `vel run --target smoke -- --live` in a desktop session with AT-SPI enabled. The application publishes an Inbox heading, a Save draft button and a text input containing hello. Activate Save draft through the accessibility bus within 30 seconds. The button changes to Saved for one second before the program exits. Without the argument a second private bus connection activates the same button automatically.

To exercise the external client path on an isolated desktop bus, first build the target in `ui/` using `vel build --target smoke`, then run `sh check-live.sh`. This uses the system `dbus-send` tool. [The script](ui/check-live.sh) discovers the application through the registry, reads the button's name, invokes its action and verifies the updated name independently of Vel's D-Bus client.

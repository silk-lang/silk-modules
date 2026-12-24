# Desktop accessibility adapters

The [AppKit adapter](../macos/lib.silk) and [Windows UI Automation adapter](../windows/lib.silk) accept the [Silk AccessKit](../README.md) schema. Their native providers are the Objective-C and COM C sources from [the original Silk AccessKit at f87d615](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/accesskit). They retain the original Silk's C ABI. See [AUTHORS](../AUTHORS), [LICENSE-MIT](../LICENSE-MIT), [LICENSE-APACHE](../LICENSE-APACHE) and [LICENSE.chromium](../LICENSE.chromium).

## Adding a provider

Add the appropriate package under the app's `[dependencies]`. For example, use `accesskit_windows = { path = "../accesskit/windows" }` or `accesskit_macos = { path = "../accesskit/macos" }`. Import it as `ui`. Link the corresponding native source and platform libraries described below.

1. On the window thread, create one `ui.NativeSink` for the lifetime of the window. Check for `.None` if the platform or window is unavailable. Use `sink.requested()` to defer creating the tree until an accessibility client requests it.
2. Create `var model = ui.make(allocator, focused)`. For the initial tree and each incremental update, call `try model.update(update)`. A false result indicates rejection by the consumer. On success call `sink.publish(&model)` before the next change. The sink checks the adapter platform and revision. Apply changes to host focus with `try model.setHostFocus(focused)` followed by the same publication step. If serialization runs out of memory after the tree update succeeded, retry `try model.sync()` before publishing.
3. In the window event loop, call `try sink.pump(allocator, &mut model)`. Pass each request from `model.takeRequests()` to the toolkit via its `get()` method. Keep the queue alive until the toolkit finishes reading the borrowed strings. Call `sink.detach()` before destroying the window. Dropping the sink also detaches it.

The portable model can be used without a native sink. Read the current bytes with `model.current.record(id)`. The model exposes the root list, focus, changed and removed IDs, notifications, and encoded old and new UIA property values. Feed test input with `model.enqueue(action)`. Use `ui.desktop.mac` or `ui.desktop.win` for role, tag, flag, pattern, action and event constants.

## Silk UI windows

The optional [silkui_desktop_access package](ui/lib.silk) connects these providers to a retained Silk UI tree. Add a path dependency on `accesskit/desktop/ui` and link the appropriate provider as described below. Keep one session per window on its owning thread.

* On macOS call `Session.forAppKit(allocator, id, focused)` with the native window ID. For Windows call the unsafe `Session.forHwnd(allocator, hwnd, focused)` with the live HWND from the Win32 raw surface. Both constructors return an option. Destroy the session before the window.
* Call `setFocused` on a host focus change. The session waits for an accessibility client to request the tree, detectable with `wanted()`. After layout, call `publish(&tree, &runtime, scale, title)` for the first full tree and subsequent deltas. A frame with unchanged content and title produces no provider update.
* Call `pump(&mut tree, &mut runtime)` before replacing a snapshot. It drains platform actions, checks the target generation and delivers input to the application runtime. Process the resulting events and publish another frame as needed.
* From `accesskit/desktop/ui`, run `silk run --target tests --backend=direct -O3 --cfg allocChecks` and repeat with LLVM. Both backends passed portable AppKit and UIA checks for incremental publication, focus, clicks, text replacement and a recycled ID. The object targets `appkit` and `uia` cross-compiled for macOS arm64 and Windows x64 on Linux. Native screen reader interaction on those operating systems remains unverified.

See the [AT-SPI session](../unix/ui/lib.silk) for Linux.

## Platform details

* On macOS, `NativeSink.forWindow(window)` takes the window bridge's numeric identifier. The unsafe `NativeSink.forView(pointer)` accepts a live NSView. The provider handles accessibility hit testing, screen coordinates, focused elements, actions, text ranges, announcements, selected rows, and VoiceOver attributes including the heading level and logical position and size of feed articles.
* On Windows, the unsafe `NativeSink.forWindow(hwnd)` accepts a live HWND as a 64-bit integer. The provider handles WM_GETOBJECT, fragment navigation, UIA events and the Toggle, Invoke, Value, RangeValue, ScrollItem, SelectionItem, Selection, Text, ExpandCollapse and Window patterns.
* Both platforms use length-prefixed UTF-8 data and UTF-16 indices, with individual character bounds and inherited formatting. Selection indices convert to AccessKit character positions, including supplementary-plane characters. A password document emits a bullet for every supplied character and uses uniform metrics. Each span table is limited to 65,536 entries, as in the original Silk. The root-tree consumer preserves full 64-bit IDs and does not yet support grafting additional trees.

Each publication serializes included elements into a reusable contiguous snapshot. An exact comparison against the previous snapshot avoids hash collisions and limits native updates to changed records. UIA property comparisons index the old record once. Text geometry and offset tables are built in one pass over the characters. Two complete serialized snapshots are retained. The model still traverses the tree on each update, and byte equality of the rendered text cannot detect every change to an individual source run or selection boundary with an identical rendered result. Comparative performance against the original Silk and native assistive-technology behavior are unverified.

## Verification

Run the following from the module repository root on Linux. Adjust the tool paths to the installed compiler and Zig.

```sh
export SILK="$PWD/build/selfhost/bin/silk"
for os in macos windows; do
  (cd accesskit/$os && "$SILK" run --target tests --backend direct -O3)
  (cd accesskit/$os && "$SILK" run --target tests --backend llvm -O3)
done
ZIG=zig python3 accesskit/check-desktop.py windows
python3 accesskit/check-desktop.py macos
```

[Portable conformance tests](conformance/lib.silk) exercise the upstream role, record, text, update, notification, action and selection cases. They also cover invalid updates, truncated fields, UTF-16 surrogate pairs, inherited format data and masked values. The [Windows](../windows/tests.silk) and [macOS](../macos/tests.silk) suites contain additional queries against real detached providers on their corresponding systems.

[The build helper](../check-desktop.py) isolates each object build in a temporary cache. Windows uses Zig cc to link the Silk x64 objects, [uia.c](../windows/native/uia.c), [the MinGW compatibility shim](../windows/native/mingw.c), UIAutomationCore, OleAut32 and User32. Run `build/accesskit/accesskit-windows.exe` on Windows. The shim uses the GNU stack probe and a malloc-compatible alignment fallback for the current Silk CRT interface. Requests for over-aligned allocations can fail.

The macOS mode cross-compiles Silk objects for both Intel and Apple Silicon. On a Mac with the Apple SDK it also links [adapter.m](../macos/native/adapter.m) with Cocoa, ARC and blocks. Use `python3 accesskit/check-desktop.py macos --run` there to execute the native tests. Linux verification covers Silk object generation for macOS and the linked Windows executable. It does not exercise VoiceOver or a running Windows UIA client.

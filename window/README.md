# Windows

The package exposes a deterministic headless platform and an optional [Linux X11 host](X11.md). Import `window` in either case. Only the native connection opens Xlib.

## Headless windows

The `window` package ports the [headless platform](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/native/modules/platform/window/src/headless.silk) for testing UI loops without a display. Declare a path dependency on this directory and import `window`. See [the layout preview](../integration/preview.vel) for an event loop and [tests.vel](tests.vel) for more examples.

- `HeadlessPlatform.make(alloc)` owns window records, event payloads, and copies of names, paths and clipboard bytes. Keep the allocator alive until the platform and any extracted events are dropped.
- Open with `openWindow(WindowOptions.make(title, width, height))`. The ID is one-based, unique for the platform lifetime, and indexes the record directly. Closed IDs become invalid. Read current state through `window(id)`.
- `nextEvent()` polls without sleeping. Visible windows start with a resize event and a pending frame. `resize` queues a resize, while `changeScaleFactor` queues the scale change before the resize. `setContentSize` changes the size without a resize event. The FIFO drains before frames. Requests coalesce and hidden or minimized windows wait. Each delivered frame advances the simulated clock by `refreshInterval` seconds, initially 1/60. `push` injects a typed event, including keyboard, mouse, touch and IME input. The queue reuses storage and compacts after consuming at least half the entries.
- `MenuBar` stores ordered steps, nested menus, shortcuts and checked or disabled items. The platform records the counts for menu bars, trays and context menus. Replacing an open context menu reports its dismissal. Use `newDialog` and `closeDialog` to simulate file selection or cancellation. `dropFiles` queues enter, move and drop events. URL, path, badge, progress, notification and file drag operations only record state.
- Clipboard writes replace the whole item on success. A rich item exposes plain text, HTML and PNG in that order. The first entry of each supported type wins. `readClipboard` and `readClipboardType` **borrow** the contents until the next mutation. Supply UTF-8 for text entries.

The event payloads use logical points. Cursor images use RGBA bytes, 1–256 pixels per side with the hot spot inside. The headless backend records the dimensions and hot spot. It does not expose a drawing surface, run a native dialog, manage OS resources, or provide WebGPU, Metal or browser services.

Run `vel task check window both` and `vel task optimized window both`. With the [package compiler](../README.md#local-packages), run `vel run --target preview` from the checkout root.

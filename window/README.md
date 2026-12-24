# Windows

The package exposes a deterministic headless platform an optional [Linux X11 host](X11.md) and an optional [macOS host](COCOA.md). Import `window` in each case. Only the native connections open the libraries of the system. The optional [native bridge](bridge/README.md) also supports Wayland, Win32 and AppKit.

## Headless windows

The `window` package ports the [headless platform](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/native/modules/platform/window/src/headless.silk) for testing UI loops without a display. Declare a path dependency on this directory and import `window`. See [the layout preview](../integration/preview.silk) for an event loop and [tests.silk](tests.silk) for more examples.

- `HeadlessPlatform.make(alloc)` owns window records, event payloads, and copies of names, paths and clipboard bytes. Keep the allocator alive until the platform and any extracted events are dropped.
- Open with `openWindow(WindowOptions.make(title, width, height))`. The ID is one-based, unique for the platform lifetime, and indexes the record directly. Closed IDs become invalid. Read current state through `window(id)`. Calling `startWindowDrag(id)` on an open window increments its `dragRequests` count.
- `nextEvent()` polls without sleeping. Visible windows start with a resize event and a pending frame. `resize` queues a resize, while `changeScaleFactor` queues the scale change before the resize. `setContentSize` changes the size without a resize event. The FIFO drains before frames. Requests coalesce and hidden or minimized windows wait. Each delivered frame advances the simulated clock by `refreshInterval` seconds, initially 1/60. `push` injects a typed event, including keyboard, mouse, touch and IME input. The queue reuses storage and compacts after consuming at least half the entries.
- `MenuBar` stores ordered steps, nested menus, shortcuts and checked or disabled items. The platform records the counts for menu bars, trays and context menus. Replacing an open context menu reports its dismissal. Pass `OpenDialog.file(title, extensions)` to `openFileDialog` or `SaveDialog.named(title, name, extensions)` to `saveFileDialog`. Call `closeDialog` with the returned ID and a list of paths to simulate selection, or with an empty list to simulate cancellation. `dropFiles` queues enter, move and drop events. URL, path, badge, progress, notification and file drag operations only record state.
- Clipboard writes replace the whole item on success. A rich item exposes plain text, HTML and PNG in that order. The first entry of each supported type wins. `readClipboard` and `readClipboardType` **borrow** the contents until the next mutation. Supply UTF-8 for text entries.

The event payloads use logical points. Cursor images use RGBA bytes, 1–256 pixels per side with the hot spot inside. The headless backend records the dimensions and hot spot. It does not expose a drawing surface, run a native dialog, manage OS resources, or provide WebGPU, Metal or browser services.

Run `silk task check window both` and `silk task optimized window both`. With the [package compiler](../README.md#local-packages), run `silk run --target preview` from the checkout root.

## Retained canvas layers

`CanvasLayers.make(alloc, width, height, scale)` creates a display-independent software compositor with an optional full-size background from `setBase`. The scene and its clips use top-left device-pixel coordinates. Supply premultiplied `0xRRGGBBAA` words for all surfaces. Each side supports up to 32,767 pixels. The initial background is transparent black.

1. Call `create()` outside a transaction for a hidden layer. Layers paint in creation order. The returned ID remains stable when another layer is removed.
2. Call `begin()`, then `set(id, state, .Some(surface))` with a `CanvasLayerState` and a `CanvasSurface`. The compositor copies the frame and reuses staging storage. Further changes can pass `.None` to keep that frame. A zero layer scale inherits the scene scale. Coordinates already include the device scale.
3. Call `commit()` to publish all updates together, or `cancel()` to discard them. Inspect committed data with `current(id)` and `surface(id)`. Borrowed pixels are valid until mutation. Call `remove(id)` outside transactions to release a layer.
4. On X11 call `presentLayers(windowId, &mut layers)` for a scene matching the window extent. It uploads the union of changed bounds, retaining damage on failure. Call `invalidate()` when switching presentation sources. For other targets use `render(region, output)` with `damage()` or `extent()` and a tightly packed output buffer, then `presented()` after successful upload.

[Layer tests](canvas_tests.silk) cover clipping, stacking, opacity, frame retention, cancellation and damage. The CPU renderer uses nearest-neighbor sampling and hard-edged rounded clips. The Darwin-specific transaction bindings are in the separate bridge package.

## Optional desktop and browser hosts

The [native window bridge](bridge/README.md) adds separate Win32, Wayland,
X11 and AppKit source backends. It includes the Core Animation, IOSurface
and Metal transaction bindings separately from the CPU compositor. The
[browser host](browser/README.md) uses WebAssembly and JSPI in Chromium.

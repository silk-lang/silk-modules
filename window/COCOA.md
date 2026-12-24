# macOS

`CocoaPlatform` opens windows on Apple silicon through the Objective-C runtime. The frameworks are loaded when the program connects, so no native code, headers or linker flags are needed. It has the same calls as [`X11Platform`](X11.md) for windows, the keyboard and the mouse.

```silk
var p = match CocoaPlatform.connect(a) { .Ok(v) => v, .Err(_) => { return 1 } }
var id = match p.openWindow(WindowOptions.make("Silk", 640, 360)) { .Ok(v) => v, .Err(_) => { return 1 } }
while (true) {
  if let .Some(event) = p.nextEvent() { /* ... */ }
}
```

- Connect once, on the main thread, and stay there. `nextEvent()` never waits.
- `metalLayer(id)` is the `CAMetalLayer` that fills the window, for `NativeSurface.Metal` of the `webgpu` package. Let go of the GPU surface before the window closes.
- Positions and sizes are points from the top left. Multiply by `scaleFactor(id)` for pixels. `Resized` tells the new scale too.
- `capturePointer(id, true)` hides the pointer and holds it still. `MouseMoved` then goes on without limits.
- The close button, Command W, Command Q and Quit in the Dock all arrive as `CloseRequested`. Nothing closes until you call `closeWindow`.
- While someone drags an edge of the window, AppKit keeps the thread, so drawing waits until the end of the drag.
- `runtime()` gives an `Objc` for messages of your own.

Text comes one key at a time, without dead keys or input methods. `readClipboard()` and `writeClipboard(text)` copy text. Menus, dialogs, other things on the clipboard, input methods and drag and drop are in the [native bridge](bridge/README.md).

The check in [gfx3d/examples](../gfx3d/examples/window_check_macos.silk) opens a window on a Mac, posts keys and the mouse to it, and runs in CI.

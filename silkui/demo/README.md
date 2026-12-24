# Native SilkUI examples

This package adapts [ui-tree-demo](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/demo) and the [direct window examples](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/window) for X11. A single event loop drives the Silk tree, layout, host runtime, [fixture painter](../browser/scene.silk), platform clipboard and IME. It uses [native WebGPU](../../graphics/ui_renderer/) or the CPU renderer.

| Mode | Interaction |
|---|---|
| Default | The inbox scrolls, including its nested scroll region. Click New to add and reveal a message. Archive removes the selected message. Tab, Shift+Tab, Enter and Space work on the buttons and messages. |
| `--editor` | Click or drag to select. Double-click for words, triple-click for lines, or Shift-click to extend. Up, Down, Home and End follow wrapped lines. Drop files on a writable field to insert their paths. Try the clipboard, undo and redo. Tab selects the next field's text. The last field is read-only. |
| `--cards`, `--form` | Display the two other browser fixtures, including SVG icons, a photo, clipping, chart paths and rounded dashed edges. |
| `--counter` | Activate the focusable counter to change Click me to Clicked. |
| `--list` | Scroll a million uniform rows. |
| `--varied` | Scroll ten thousand rows with five alternating heights. |
| `--feed` | Scroll a hundred articles with headings and paragraphs. |
| `--gpu-canvas` | Draw the original WebGPU triangle. Activate Draw again to change the background and label. |

The inbox, editor, cards and form use the [browser fixture layout](../browser/README.md). They reflow when the window resizes. The painter retains paragraph geometry across frames and invalidates it when the label, font or available width changes.

The X11 editor highlights a drop target in teal. A drop places the caret at the pointer and inserts all paths as one undoable edit. It leaves files unopened. The editor reads clipboard data without blocking the event loop. Paste records include valid HTML and PNG bytes when offered. The editor inserts plain text and leaves a selection unchanged for image-only content. A focus change or edit while the selection owner is responding cancels the pending paste.

The virtual lists accept the wheel, arrows, Page Up, Page Down, Home and End. [The controller](list.silk) reuses mounted nodes and label storage across range requests. It retains a focused row outside the viewport. The uniform million-row case uses no per-row allocation. Variable-height measurement uses the tree's indexed prefix sums.

## Run

From this directory use `silk run --backend=direct -O3 -- --cpu --editor` for an interactive CPU example. For WebGPU, first prepare [Dawn](../../gpu/README.md) with `sh gpu/prepare.sh` from the repository root. Omit `--cpu` to present through WebGPU. The triangle always requires Dawn. Its default path samples the BGRA canvas texture directly on the same device as the compositor. CPU composition and visual checks perform a GPU readback.

For automated checks use a disposable, unobscured, 24-bit X11 screen. Set `VK_DRIVER_FILES` only when using the corresponding software Vulkan driver.

```sh
export VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json
xvfb-run -a -s '-screen 0 1280x900x24' sh check.sh
```

[The script](check.sh) builds optimized Direct and LLVM executables with allocation checking. Each `--check` run presents three frames, injects fixture-specific events, checks unchanged-frame glyph and texture reuse, and reads back the complete window in one X11 request. CPU presentation must match exactly. WebGPU uses the upstream frame tolerance. The inbox test additionally checks its 60.25-pixel wheel delta, hover, Tab focus and add/archive mutations. The editor script checks replacement, undo, redo, drop highlighting, read-only exclusion and undo after a file drop. The list scripts jump 3,200 pixels and verify the pinned first row. The triangle check verifies the center and background pixels in the source texture before comparing the presented frame.

## Limits

The demo uses one X11 window and thread. The upstream inspector server, separate platform thread, draggable scrollbar thumbs, independent application GPU devices and cross-device texture sharing are outside this example. The inbox has 45 additional row slots. Virtual rows use 84 slots and a maximum viewport height of 2,048 pixels. Feed articles use a fixed height. The bundled fonts are subsets. The 512 by 512 glyph texture can fill with enough distinct characters or styles. Theme changes, platform input methods beyond the X11 backend and the original Silk performance comparisons remain open.

The [Linux accessibility example](../../accesskit/unix/ui/) runs independently of the visual compositor.

# Loom on X11 and WebGPU

This optional package runs the [Gallery, Showcase, Todo and Counter](../README.md)
models, the [Reader navigation demo](reader.vel) and [Pad](../../guide/README.md) in a native Linux window. The host translates window events with
SilkUI, uses its editor for the fields and builds a shared display list for
the [WebGPU renderer](../../../graphics/ui_renderer/README.md) and CPU compositor.
The browser examples and core Loom package do not require Dawn.

## Running

For WebGPU, run `sh gpu/prepare.sh` from the repository root as described in
[GPU setup](../../../gpu/README.md). Run these commands **from this directory**
so the executable can find Dawn and the WGSL files. Use an X11 display with
a Vulkan adapter or select Chromium SwiftShader as shown below. Pass
`--cpu` to skip loading Dawn and render on the CPU.

```sh
vel run --backend=llvm -O3
vel run --backend=llvm -O3 -- --showcase
vel run --backend=llvm -O3 -- --todo
vel run --backend=llvm -O3 -- --counter
vel run --backend=llvm -O3 -- --reader
vel run --backend=direct -O3 -- --pad --cpu
vel run --backend=direct -O3 -- --cpu
```

- In Gallery, use Tab and Shift+Tab between controls, arrow keys in menus,
  lists and tabs, Space or Enter to activate, and Escape to dismiss. Drag
  the slider or adjust it with arrows, Page Up, Page Down, Home and End.
  Enter submits the name and inserts a newline in Notes. The fields support
  selection, undo, redo, clipboard commands and composition. The Delete
  draft dialog cycles focus and returns it to the trigger. Switch to
  Virtual and scroll through 10,000 rows.
- Showcase lets you choose any of the 15 exhibits, toggle dark mode, choose
  a preview width and inspect actions. Scroll over a wide stage to pan it.
- In Todo, Enter in the draft or Ctrl+N adds a task. Toggle, filter, delete,
  scroll and clear completed tasks. The in-memory store completes saves
  synchronously.
- In Counter, press Up, Down or Ctrl+R. Auto and Stop change the one-second
  subscription in Loom's runtime.
- In Reader, scroll the 31-article feed with the wheel or Page Up, Page
  Down, Home and End. Open an article, follow the related link or press
  Share to copy the example link. Escape and Back pop the current sheet
  or article. The feed loads in 400 ms and each article in two seconds
  on a cancellable worker. Popping a loading article avoids waiting for
  completion. Article 31 also starts a 1.2-second task on a second
  worker so the UI stays responsive. Links use in-memory paths.
- In Pad, use Ctrl+N for New, Ctrl+O for Open, Ctrl+Shift+S for Save As,
  Ctrl+Shift+C to copy the whole note and Ctrl+W to request a close.
  Enter a UTF-8 file path and press Enter. Saving to an existing path
  requires confirming replacement. Press Escape to cancel. Pad asks
  before closing an edited note. New and Open replace the current note.
  The Dark and Light buttons change appearance.

## Original demo targets

The following targets open directly into the three upstream demos. The
default executable and its flags remain available.

```sh
vel run --target loom-demo --backend=llvm -O3 -- --check
vel run --target loom-components-demo --backend=direct -O3 -- --check
vel run --target loom-components-demo --backend=llvm -O3 -- --showcase
vel run --target loom-navigation-demo --backend=llvm -O3
```

The Todo check clicks Add and presses Tab. It requires Task 4 and focus on
the All filter. The Components check clicks Save, presses Tab and requires
the Saved status and focus on Reset. Both compare that frame and a resized
frame against CPU output. The default executable's `--check` and
`--check --todo` still run the longer keyboard and pointer exercises.
The navigation check exercises the Reader workflow. These examples use
their own display lists. They do not expose a live inspector tree.

## Checking the window

Use an unobscured disposable 24-bit X server without a window manager,
at least 1072 × 704. For example, start
`Xvfb :77 -screen 0 1280x800x24 -noreset -nolisten tcp` in another shell.
Change the backend to `direct` to check the second code generator.

```sh
export DISPLAY=:77
export VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json
vel build --backend=llvm -O3
demo=.vel-cache/out/loom_examples_native
for mode in '' --todo --counter --showcase --pad --reader
do
  "$demo" --check $mode || exit 1
  "$demo" --check --cpu $mode || exit 1
done
```

The [fixtures](fixtures.vel) exercise the upstream keyboard sequence, modal
focus, dismissal, pointer selection and drag, virtual list limits, all
exhibits, task saves, timer cancellation, Reader push and pop, article cancellation, clipboard sharing and Pad file operations.
The Pad fixture uses a temporary note and the X11 clipboard. The host checks a repeated
frame for glyph uploads and GPU handle growth. It compares all channels
of the X11 drawable using the shared `X11Platform.readPixels` API, before interaction and
again after resizing. CPU output must match exactly. WebGPU uses
`Tolerance.frame()` from the renderer. A Direct and LLVM SwiftShader run
each passed twelve GPU readbacks and their CPU counterparts. CPU readbacks
were exact. Across these six demos the maximum SwiftShader channel
difference was 33. The GPU shader and the analytic CPU rasterizer differ
at curved edges.

## Upstream image comparison

Use Pillow and the original modules checkout alongside vel-modules.
`--snapshot` writes the CPU reference image and exits. The optional
`--scene` flag applies the actions from
`loom-components/tests/src/goldens.silk` before the first presentation.

```sh
vel build --backend=llvm -O3
.vel-cache/out/loom_examples_native --cpu --scene menu --snapshot /tmp/gallery-menu.png
python3 goldens.py --exact
```

[goldens.py](goldens.py) reports the channel differences against the four
Silk PNGs. Supply `--source DIR` to choose another goldens directory.
The upstream test allows an absolute difference of at most two on every
channel. Use `--strict` for that threshold or `--exact` for byte equality
of decoded RGBA. Both optimized backends matched all 9,574,400 channel
values in the Start, Menu, Dialog and Lists scenes against Silk `f87d615`.

The [canvas](canvas.vel) uses font ascenders and quarter-pixel glyph
positions, snaps both edges of box decorations and stores coverage masks
for the canvas marks using [vector_coverage](../../../vector_coverage).
Buttons and tabs use measured label widths. The overall Gallery layout
still follows the original snapshot coordinates. Field wrapping, cursor
motion in complex scripts and clipping can differ from SilkUI. The
native example uses bundled Noto Sans subsets, a single 1024 × 1024
monochrome atlas, and device-pixel dimensions. It has no accessibility
tree, live inspection, automatic DPI scaling or non-X11 platform support.

## Performance

`vel run --backend=llvm -O3 -- --bench` runs without a display. It times
500 scene builds after one warm-up and fails if a repeated scene queues
new glyph uploads. This excludes presentation and GPU execution.

The new Gallery submits 249 primitives per frame, down from 266. In 11
alternating process pairs on a shared Linux host pinned to one logical
CPU, median process CPU time for `loom-components-demo --bench` including
startup changed as follows. Both builds used the same self-hosted Vel
compiler and renderer.

| Backend | Vel modules `9de1be8` | Current |
| --- | ---: | ---: |
| Direct -O3 | 267.75 ms | 229.60 ms |
| LLVM -O3 | 96.29 ms | 83.63 ms |

These numbers compare two Vel revisions. Silk application performance
remains unmeasured.

Interactive GPU rendering keeps the atlas, shape plans, shaped label runs
and instance buffers between frames. The native window requests a new
frame in response to an input or a timer. It allocates CPU reference
buffers only for CPU presentation, checks or PNG capture.

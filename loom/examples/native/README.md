# Loom on X11 and WebGPU

This optional package runs the [Gallery, Showcase, Todo and Counter](../README.md)
models, the [Reader navigation demo](reader.silk) and [Pad](../../guide/README.md) in a native Linux window. The host translates window events with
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
silk run --backend=llvm -O3
silk run --backend=llvm -O3 -- --showcase
silk run --backend=llvm -O3 -- --todo
silk run --backend=llvm -O3 -- --counter
silk run --backend=llvm -O3 -- --reader
silk run --backend=direct -O3 -- --pad --cpu
silk run --backend=direct -O3 -- --cpu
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
silk run --target loom-demo --backend=llvm -O3 -- --check
silk run --target loom-components-demo --backend=direct -O3 -- --check
silk run --target loom-components-demo --backend=llvm -O3 -- --showcase
silk run --target loom-navigation-demo --backend=llvm -O3
```

The Todo check clicks Add and presses Tab. It requires Task 4 and focus on
the All filter. The Components check clicks Save, presses Tab and requires
the Saved status and focus on Reset. Both compare that frame and a resized
frame against CPU output. The default executable's `--check` and
`--check --todo` still run the longer keyboard and pointer exercises.
The navigation check exercises the Reader workflow. These examples use
their own display lists. A host can opt into semantic capture through
`Canvas.trace.collect` and `Canvas.trace.active`.

## Inspector scenes

The [native inspector view](../../devtools_view/mod.silk) builds a display
list from a captured semantic tree. It runs without a window or GPU. An
embedding host can draw it alongside an application, pass hits to
`activate` and forward edits to the target. Its local compact-button adapter
supports padding, border radius and font weight. The [socket inspector](../../devtools_panel.silk)
handles the full editing protocol independently.

```sh
silk build --target inspector --backend=direct -O3
.silk-cache/out/inspector styles-edited /tmp/styles.txt /tmp/styles.png
.silk-cache/out/inspector frames /tmp/live.txt /tmp/live.png
.silk-cache/out/inspector frames /tmp/remote.txt /tmp/remote.png frames.jsonl
python3 inspector_goldens.py --exact
```

[inspector_goldens.py](inspector_goldens.py) selects elements and tabs by hit
testing the rendered panel. It drives the native Todo example and compares
the twelve inspector scenes with the original Silk tree and CPU image fixtures. The
Program scenarios supply the journal from the original Silk's `Inspected.reportProgram`
through a typed in-process interface. The socket and generic view-batch
paths have separate tests.

The Frames check first verifies counters taken from the live Silk display
list. It then replays [two protocol replies](frames.jsonl) from the original Silk
reference host to compare the same timeline and statistics. Internal
counters such as style cache hits and layout probes depend on the host
implementation. The optional fourth argument supplies a recording in JSON
Lines format with the `stats` and `frames` replies. Omit it for live metrics.

To regenerate the reference replies from the sibling modules checkout
at `f87d615`, run `python3 record_frames.py --silkc /path/to/silkc` with
the original Silk 0.1.0-dev.122. The recorder builds a temporary copy that excludes the
unrelated window integration tests. It records the replies from the live
protocol and runs the original golden assertions.

## Checking the window

Use an unobscured disposable 24-bit X server without a window manager,
at least 1072 × 704. For example, start
`Xvfb :77 -screen 0 1280x800x24 -noreset -nolisten tcp` in another shell.
Change the backend to `direct` to check the second code generator.

```sh
export DISPLAY=:77
export VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json
silk build --backend=llvm -O3
demo=.silk-cache/out/loom_examples_native
for mode in '' --todo --counter --showcase --pad --reader
do
  "$demo" --check $mode || exit 1
  "$demo" --check --cpu $mode || exit 1
done
```

The [fixtures](fixtures.silk) exercise the upstream keyboard sequence, modal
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

## Upstream image and tree comparisons

Use Pillow and the original modules checkout alongside silk-modules.
`--snapshot` writes the CPU reference image. `--describe` records the
example's semantic tree using unsnapped CSS geometry. The optional
`--scene` flag applies the actions from the original Silk golden tests before
the first presentation.

```sh
silk build --target loom_examples_native --backend=llvm -O3
demo=.silk-cache/out/loom_examples_native
"$demo" --cpu --scene menu --snapshot /tmp/gallery-menu.png --describe /tmp/gallery-menu.txt
"$demo" --cpu --todo --scene highlight --snapshot /tmp/todo-highlight.png
python3 goldens.py --exact
```

[goldens.py](goldens.py) compares the four Gallery scenes, two Counter
scenes, two Todo scenes and the inspector's selection and hover overlay.
Supply `--source DIR`, `--examples-source DIR` and `--devtools-source DIR`
to override the three upstream directories. Use `--strict` to enforce the
upstream per-channel tolerance of two or `--exact` for byte equality of
decoded RGBA. Both verify the text snapshots byte for byte. Both optimized
backends matched every text snapshot and all 11,734,400 channels at the original Silk
`f87d615`. The overlay comparison selects a button by label and hovers
a heading in the local semantic tree. The socket round trip runs separately
in the DevTools task.

The [canvas](../../native_canvas.silk) uses font ascenders and quarter-pixel glyph
positions, snaps both edges of box decorations and stores coverage masks
for the canvas marks using [vector_coverage](../../../vector_coverage).
Buttons and tabs use measured label widths. The overall Gallery layout
still follows the original snapshot coordinates. Field wrapping, cursor
motion in complex scripts and clipping can differ from SilkUI. The
native example uses bundled Noto Sans subsets, a single 1024 × 1024
monochrome atlas, and device-pixel dimensions. It has no accessibility
tree, live inspection, automatic DPI scaling or non-X11 platform support.

## Performance

`silk run --backend=llvm -O3 -- --bench` runs without a display. It times
500 scene builds after one warm-up and fails if a repeated scene queues
new glyph uploads. This excludes presentation and GPU execution.

Shaped runs of at least three glyphs cache their ink bounds. One bounds
tree insertion orders the whole run. The nine-scene comparison checks
that this optimization preserves exact pixel values. Nine alternating
process pairs on one logical CPU measured the following median process
CPU times in milliseconds, including startup and 500 scene builds. Both
builds used `-O3 --cfg allocChecks` and the same compiler.

| Example | Direct before | Direct after | LLVM before | LLVM after |
| --- | ---: | ---: | ---: | ---: |
| Gallery | 154.51 | 63.49 | 51.93 | 27.87 |
| Todo | 66.79 | 29.77 | 21.85 | 13.88 |
| Counter | 8.52 | 6.44 | 4.26 | 3.71 |

The baseline used the native examples from Silk modules `4b25756`.
The original Silk application performance remains unmeasured.

Interactive GPU rendering keeps the atlas, shape plans, shaped label runs
and instance buffers between frames. The native window requests a new
frame in response to an input or a timer. It allocates CPU reference
buffers only for CPU presentation, checks or PNG capture.

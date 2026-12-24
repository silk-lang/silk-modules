# Ghostty for Loom

These independent Silk packages port the terminal component, PTY demo and
browser demo model from `loom/modules/ghostty`. Applications using Loom
without its optional terminal adapter need no Ghostty library.

## Build and run

Follow the [VT prerequisites](../ghostty_vt/README.md). Run these commands
from the repository root on Linux/glibc.

```sh
python3 ghostty_vt/scripts/prepare
sh ghostty/demo/prepare
(cd ghostty && silk run)
(cd ghostty/demo && silk run)
(cd ghostty/web && silk run)
silk run --target loom-ghostty-tests
silk run --target loom-ghostty -- --check
```

The final command needs X11. It opens a window, runs a fixed child command,
sends text and Enter, verifies the title, terminal response and child exit
code, then checks an actual window pixel. Run `silk run --target loom-ghostty`
to open an interactive shell. The demo package tests also exercise a real
PTY, resize, terminal queries and interruption.

## Embedding

- `ghostty` exposes `TerminalView`, `Screen`, typed messages and outgoing
  effects. Use `writeText` or `write` for a single update. For a burst of
  output, use `feed` repeatedly and call `refresh` once. Process `pending()`
  then call `clearPending()`, or take ownership with `take()`.
- Build the screen from the view after a revision or focus change. The screen
  retains its buffers, groups adjacent ASCII cells with matching styling and
  positions wide glyphs by column. The speech log filters ANSI control sequences
  across writes and bounds retained announcements.
- `ghostty_demo` owns the PTY and connects outgoing bytes, resize, clipboard
  and title changes to the host. A poll batches up to eight 16 KiB reads into
  a single snapshot. See [the X11 app](../loom/ghostty_app.silk) for timing,
  clipboard, cursor, selection and IME placement.
- [loom/ghostty_paint.silk](../loom/ghostty_paint.silk) draws a screen into a
  pixel canvas. Geist Mono covers ASCII and draws bold through its weight
  axis. Other graphemes fall back to the bundled Noto Sans and then to the
  system's fonts for their script, shrunk to fit their cells. Italics are a
  sheared outline. Box drawing and block elements are drawn on the pixel grid.
  Underlines follow SGR 4:n (single, double, curly, dotted, dashed), as they
  do in the retained tree and the SVG view. A 120×40 screen draws in about
  2 ms.
- `loom.ghostty.mount` uses a dedicated Silk UI tree and a parallel paint
  array. Reserve at least `FIRST_RUN + screen.runs().len` slots. The tree
  borrows run strings. Remount after rebuilding the screen and keep its storage
  alive until unmount. Use `dispatch` with a Silk UI runtime or `route` for
  normalized input alone.
- `ghostty_web` implements the in-process demo shell. `loom.ghostty.html`
  emits escaped static SVG with an accessible log. Serve
  [terminal.css](web/terminal.css) as the page stylesheet. For a live
  browser shell, see the [Wasm launcher](../loom/wasm/README.md#ghostty-terminal).

## Remaining platform work

The PTY and window targets were run on Linux x86_64 only. The macOS
(openpty) and Windows (ConPTY) PTY paths build with `sh ghostty/demo/prepare`
(Git Bash or MSYS2 with Clang and llvm-ar on Windows), and the task files pick
each platform's libraries, but neither has been run on a real machine yet.
Their C sources compile with `-Werror` for arm64 and x86_64 macOS and Windows,
and the Silk packages compile for both. There is no cross-platform performance
comparison with the original Silk implementation yet.

## Timing

Run `(cd ghostty/bench && silk run --backend=direct -O3)` and repeat with
`--backend=llvm`. The benchmark warms the screen buffers, measures the median
of nine batches of 100 styled 120×40 screen rebuilds and checks the total run
count. It excludes terminal parsing, snapshot creation and window drawing.

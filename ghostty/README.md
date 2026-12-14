# Ghostty for Loom

These independent Vel packages port the terminal component, PTY demo and
browser demo model from `loom/modules/ghostty`. Applications using Loom
without its optional terminal adapter need no Ghostty library.

## Build and run

Follow the [VT prerequisites](../ghostty_vt/README.md). Run these commands
from the repository root on Linux/glibc.

```sh
python3 ghostty_vt/scripts/prepare
sh ghostty/demo/prepare
(cd ghostty && vel run)
(cd ghostty/demo && vel run)
(cd ghostty/web && vel run)
vel run --target loom-ghostty-tests
vel run --target loom-ghostty -- --check
```

The final command needs X11. It opens a window, runs a fixed child command,
sends text and Enter, verifies the title, terminal response and child exit
code, then checks an actual window pixel. Run `vel run --target loom-ghostty`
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
  a single snapshot. See [the X11 app](../loom/ghostty_app.vel) for timing,
  clipboard, cursor, selection, IME placement and font rendering.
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

The native demo uses the bundled Geist Mono face. Italics, complete fallback
glyph coverage and the distinct underline styles need further renderer work.
The PTY and window targets were verified on Linux x86_64 only. There is no
cross-platform performance comparison with the Silk implementation yet.

## Timing

Run `(cd ghostty/bench && vel run --backend=direct -O3)` and repeat with
`--backend=llvm`. The benchmark warms the screen buffers, measures the median
of nine batches of 100 styled 120×40 screen rebuilds and checks the total run
count. It excludes terminal parsing, snapshot creation and window drawing.

# Loom examples

This package imports Loom from `silk_modules` through a path dependency.
It ports the Counter, Todo, component gallery and Showcase examples.
The Silk program owns each model and renders its view. A small local
[Chromium host](host.cjs) forwards browser events to a child process over
stdin and receives escaped Loom HTML. No server or network port is needed.

## Run

From this directory, build the executable with a current self-hosted Silk.
Install Node, Playwright and Chromium for the browser commands. Set
`CHROMIUM` if Chromium is outside `/usr/bin/chromium`. If you change the
Silk cache directory, point `LOOM_DEMO` at the resulting demo executable.

```sh
silk run --target tests
silk build --target demo --backend=llvm -O3
node host.cjs gallery
node host.cjs showcase
node host.cjs todo
node host.cjs counter
```

Each command opens its own Chromium window. The model lives until that
window closes. The adapter limits an event's text to 4 MiB.

- [Gallery](gallery.silk) demonstrates buttons, a tooltip, checkboxes,
  a switch, a slider, text submission, a modal confirmation, a File menu,
  a size picker, an Info popover, tabs and three list types. The virtual
  list has 10,000 rows and renders only the current range plus four rows
  of overscan on each side. Scroll events are coalesced per animation
  frame and request only the visible rows from Silk.
- [Showcase](showcase.silk) displays each of the 15 upstream exhibits.
  Select a stage width, switch between light and dark themes and inspect
  the action reported by the exhibit. The exhibits have fixed initial
  states. The report counts consecutive identical actions.
- [Todo](todo.silk) supports Enter and Ctrl+N, keyed list rows, filters,
  toggles, deletion and Clear done. Empty drafts use the next task number.
  The in-memory store records counts. A different host can hold the returned
  save request and call `complete` later. A stale completion cannot overwrite
  the result of a newer save. The remaining count is cached and Clear done
  compacts the active rows in one pass.
- [Counter](counter.silk) uses Loom's runtime subscriptions. Up and Down
  adjust the counter and Ctrl+R resets it. Auto subscribes to one-second
  ticks and Stop cancels the subscription.

## Native windows

The [native package](native/README.md) also runs all four examples in X11
with WebGPU or CPU drawing. It includes interaction tests, real window
readback, Gallery PNG comparisons and a display-free scene benchmark.

## Browser fixtures

With the original modules checkout alongside this repository, run
`node browser_tests.cjs` after building the demo. Pass an alternate path to
`loom/modules/loom-components/tests/goldens` as the first argument if needed.
The [tests](browser_tests.cjs) read the actual upstream text snapshots for
the start, menu, dialog and list scenes. They compare role, label, disabled,
checked, selected, focused and expanded states. They also exercise the
keyboard, pointer, virtual scrolling, multiline text, focus return, all
exhibits, keyed row identity and real-time counter ticks.

The browser uses HTML controls and a DOM adapter. Exact SilkUI node IDs,
coordinates, browser PNG comparison, live inspection
and browser Wasm deployment remain open. The example uses a synchronous
store. It does not persist the task list to disk.

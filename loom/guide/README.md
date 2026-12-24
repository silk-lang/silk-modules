# SilkUI guide examples

This directory ports the applications in
[SilkUI's guide](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/docs/examples/apps).
Run `loom/tests.silk` from the repository root to exercise the
[14 guide sessions](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/docs/tests/src).
The [model checks](tests.silk) cover timers, file dialogs, worker replies and
undo. The [tree sessions](tree_tests.silk) replay Loom hydration batches
through SilkUI and dispatch pointer, keyboard and text input. The
[stylesheet sessions](sheet_tests.silk) load the same CSS files as the
browser, including both generated Tailwind sheets.

| Upstream app | Browser query | Native command |
| --- | --- | --- |
| album, album-web | `?app=album` | `album` |
| dice-web | `?app=dice` | |
| hello | `?app=hello` | `hello` |
| pad | `?app=pad` | [`--pad`](../examples/native/README.md) |
| search | `?app=search` | `search` |
| swatches | `?app=swatches` | `swatches` |
| tree-hello | `?app=badge` | `tree-hello` |
| tree-window | `?app=tree` | `tree-window` |

## Browser

Run from the root of silk-modules. The LLVM build uses `wasm-ld` on PATH
or the executable in `WASM_LD`. The two builds produce freestanding
WebAssembly modules with no WASI or server dependencies. Serve
`build/wasm/direct/guide/` or `build/wasm/llvm/guide/` over HTTP with
the `application/wasm` MIME type. Use localhost or HTTPS for the clipboard
and File System Access APIs. The tests use Node, Playwright and local
Chromium, with no external requests. Set `CHROMIUM` if needed.

```sh
export SILK=silk
for backend in direct llvm
do
  sh loom/guide/build.sh "$backend" || exit 1
  node loom/guide/browser_tests.cjs "$backend" || exit 1
  node loom/guide/live_tests.cjs "$backend" || exit 1
done
```

[app.silk](app.silk) owns the models and renders escaped Loom views.
[guide.mjs](guide.mjs) provides browser services and patches the DOM
synchronously. It preserves keyed thumbnail identity, selection, text
composition and undo history. This standalone host has its own entry
points. For the original Loom DOM call and mutation protocol see
[loom/wasm](../wasm/README.md).

- [Album](album.silk) starts at Moonrise with two likes. Search matches
  ASCII letters case insensitively. Likes and the selected photo persist
  across filters. The twelve 160 × 120 photos, icons, Geist and Geist Mono
  in [assets](assets) come from the upstream app, including the
  [font license](assets/fonts/Geist-LICENSE-OFL.txt).
- [Pad](pad.silk) supports New, Open, Save As, Copy Note, appearance changes,
  keyboard shortcuts and a close guard. The editor keeps the note out of
  HTML patches. Dialog tickets discard stale replies, and an older save
  cannot clear a newer edit. Browser input is limited to 1 MiB of UTF-8.
  Use Chromium's file chooser for saving. The test substitutes dialog
  handles and clipboard access, then exercises the real browser editor.
- [Dice](dice.silk) supports Roll and Roll 50. It uses rejection sampling
  on browser random bytes and draws once after all replies. The tests
  substitute a loaded die and check the tally and rounded average.
- [Search](search.silk) counts primes below five million using a segmented
  sieve in a dedicated [worker](primes.mjs). Each percentage point takes
  25,000 flags. The UI can cancel and restart without accepting a stale
  answer. The tests also check the full answer of 348,513.
- [Swatches](swatches.silk) shares the chosen color with a second window.
  The user can close it from either window. Allow popups for this example.
- Hello is the guide's decrement, increment and reset counter.

## Live chapters and static guide

Open `/live/?app=board` from the generated guide directory for the original
drag and drop board. Move cards with arrow keys, add or delete them,
filter the list, and press Ctrl+Z or Cmd+Z to undo up to 50 actions.
The [board model](board.silk) stores inverse edits and avoids serializing
the board on every pointer movement. The remaining chapter names are

- `card`, `clicker`, `field`, `remote` and `tree` for the bare tree.
- `plans-sheet`, `plans-tailwind` and `inbox-tailwind` for CSS and themes.
- `menu`, `order`, `pages`, `todo`, `focus-1` through `focus-4`, and
  `stopwatch` for the [Core chapters](core.silk). The final Focus
  example records local completion times for 15-second sessions.
- `counter` and `plans` are aliases for Hello and the CSS picker.
  All standalone apps are also available. Live Pad uses a temporary
  in-memory file and live Swatches draws the preview inside its frame.

To build the guide itself, place the source modules checkout alongside
silk-modules, or pass its `silk-ui/docs` directory as the second argument.
Run from the root of silk-modules with the browser dependencies above.

```sh
for backend in direct llvm
do
  sh loom/guide/site/build.sh "$backend" ../modules/silk-ui/docs || exit 1
  node loom/guide/site/tests.cjs "$backend" || exit 1
done
```

Serve the resulting `build/wasm/<backend>/site/` at the origin root.
The [renderer](site/render.silk) uses Loom HTML and Silk Markdown to emit
34 ordinary pages, including 154 source listings and 20 live demo slots.
The [bundler](site/build.cjs) reads the original route declarations and
374 feature records. These describe the upstream Silk UI implementation.
The site retains the original examples and prose. The standalone build
does not require the source checkout after generation.

[shots.cjs](shots.cjs) creates 18 PNGs at twice the original CSS sizes
from the actual Wasm programs. It fixes worker progress to capture a
repeatable intermediate state. Run `node loom/guide/shots.cjs direct`
to refresh just the shots in the guide build. Site pages show the PNGs
until an example is ready. The window examples that replace them run
in lazy frames on a WebGPU canvas (see "Window examples in the page"
below), or as DOM guests where the browser has no WebGPU, JSPI or
adapter.

The page shell ports the original site program: the top bar with guide
tabs, a remembered Theme switch and the Menu for windows under 920 px,
the side bar for the shown guide, the sections list from 1240 px, the
previous and next cards within a guide, the home page and the page for a
missing address (`404.html`). It uses the original fonts and colors.
Following a link to another page swaps the page below the top bar, keeps
the browser history and falls back to a normal load on any failure.
Like the original, each `::demo` mounts inline in the page once it
scrolls into view. [host.mjs](host.mjs) runs the Loom guest in a shadow
root that holds the example styles, so the page and the demo keep their
own fonts and colors; the link to the full example stays until the guest
is ready and comes back if it fails. Like the original, the window
examples that replace screenshots draw on a WebGPU canvas when the
browser has an adapter.

### Window examples in the page

[window.html](window.html) is the original's `live.html`: one example per
frame (`/live/window.html?app=pad`), the first window filling the page,
later windows (Swatches' preview) under it with a bar of their own, and a
title bar with a close button for Pad. [native/web.silk](native/web.silk)
holds all twelve examples in one wasm32 module, like upstream's
`docs/live`: the same loom.ui views, Scene and CPU painter as the shots
and X11 windows, drawn at the canvas's device density and shown through
[silkui/web/app-host.mjs](../../silkui/web/app-host.mjs) on the platform
window bridge's browser backend. The album's photos, icons and fonts come
with the module; Pad's open and save come back cancelled. A browser
without WebGPU or JSPI, or an example that fails before its first frame,
goes on to the DOM guest at `/live/?app=`, which tells the page the same
things. `loom/guide/build.sh` builds it (`silk build --target
loom-guide-web` in `native`) and copies the window host next to it.

[window_tests.cjs](window_tests.cjs) opens each example in Chromium at the
size of its picture, gives it the shots' input with real pointer and
keys, reads the frame back from the canvas texture and compares it with
upstream's picture: Hello after three clicks, the tree window, Board,
Album, the plan picker, Pad with a typed note and after its close button,
Swatches and its preview all match exactly. Card, Clicker, Field, Remote
and the inbox are checked to start and draw.

```sh
sh loom/guide/build.sh direct
xvfb-run -a node loom/guide/window_tests.cjs direct
```

## Native

Use a current self-hosted Silk. Run the following from `loom/guide/native`,
including when launching an existing binary, so that Album can read
`../assets/`. Album, Hello, Pad, Search, Swatches and the tree window run the
loom.ui ports of the original examples in [views](views) behind
loom.host's `Host`, drawn on the CPU ([windows.silk](native/windows.silk)).
The commands require X11. For readback checks use a disposable 24-bit X
server.

```sh
silk run --backend=llvm -O3 -- album
silk run --backend=direct -O3 -- swatches
for backend in direct llvm
do
  silk build --backend="$backend" -O3 --cfg allocChecks || exit 1
  for app in album hello search swatches tree-window pad
  do
    .silk-cache/out/loom_guide_native "$app" --check || exit 1
  done
done
```

Each check clicks through the example, reads presented pixels back and
waits for the expected text: Hello counts, the tree window says "Clicked
again", Search starts, cancels and restarts its worker thread and waits
for 348513, and Swatches opens its preview as a second X11 window, picks
a color and closes the preview from its own window.
Album serves its photos from `../assets/` as the view names them,
draws its SVG icons in their text color, uses the two Geist faces and
checks selection, the like button, the liked filter and typed search.
Pad types a note, asks before a close loses it, keeps editing, copies the
note, cancels a save (this host has no file dialogs) and then discards
and closes.

### Shots

`loom-guide-shots` draws the pictures upstream `silk-ui/docs/shots`
draws, from the same views run with no window, the same input and the
same 2x CPU snapshot. [expected](native/expected) holds upstream's
pictures for the ported ones and `shots.py` compares them; all match
exactly. `sh loom/check goldens` runs both.

```sh
silk build --target loom-guide-shots --backend=direct -O3
python3 shots.py --strict
python3 shots.py --reference <ui-docs-shots output> --sheet /tmp/sheets native-hello
```

`native-plans-sheet` and `native-inbox-tailwind` adopt their stylesheets
with `Ui.adoptStyleSheet`, which styles the view through silkui's Styled
engine. The inbox is drawn but left out of the strict set: its card is
`width: min(100%, 26rem)`, and layout does not resolve min() sizes with a
percentage yet.

The older Pad with real menus, file dialogs and WebGPU drawing lives with
[the native Loom examples](../examples/native/README.md). Run these
commands from `loom/examples/native`.

```sh
silk run --backend=llvm -O3 -- --pad --cpu
silk run --backend=direct -O3 -- --pad --cpu --check
```

Its native check opens a temporary directory, writes and reopens a note,
cancels a dialog, tests the clipboard and exercises the close guard.

## Remaining differences

The X11 programs use in-app controls and CPU rendering except for Pad's
optional WebGPU path. Album reads fonts and icons at startup and uses a minimum
640 × 420 viewport. Its native field lacks the browser's full caret and
selection presentation, and long queries are abbreviated. Native Pad
uses a path-entry dialog, command buttons and a manual appearance switch.
It performs disk operations synchronously. An unreadable note leaves the
current text intact. There is no system menu, platform file picker,
automatic appearance subscription or macOS/Windows launcher. Browser and
native fonts, spacing, cursor behavior and accessibility can differ from
SilkUI. The tests check interactions and steady heap use across 1,000
Album updates. They do not establish pixel or timing parity with the original Silk.

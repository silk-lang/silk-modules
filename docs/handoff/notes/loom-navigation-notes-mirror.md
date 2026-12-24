---
name: Loom Notes, Mirror and navigation on loom.ui
description: Read before touching loom.ui Notes/Mirror/navigation views, windows hook, the original Silk oracles or ui_paint
---
From work "Convert Loom navigation, Notes and Mirror views", Dec 17 (verify). silk-modules PR 164.

- No upstream goldens for these: oracles made with original Silk, stored in loom/examples/native/oracle/ (*.txt + *.png + the .silk sources). Navigation oracle = loom-navigation/tests/src/oracle.silk (add `import oracle as _oracle` in tests.silk and codec/vector deps); run `$ORIGINAL_SILK test` with a fresh `--cache-dir` each edit. goldens.py runs notes/mirror/navigation scenes against ORACLE; `--only <prefix>`.
- Windows hook: loom/ui_windows.silk + loom/ui_window_host.silk (WindowSet); Driver/Surface hook fields appended at struct END.
- Navigation: loom/ui_navigation.silk (Stack<S>, Screens passed to methods) + loom/navigation_reader.silk; test loom-navigation-ui-tests.
- Native App holding one more Scene by value gives bogus V0075 at App.make on release 690 (any Scene type). Workaround: raw pointer field + App.nav()/navMut().
- Parity fixes: empty font-family must resolve to "Noto Sans" (TextMeasurer.withDefault) or weights 600/700 measure with the regular face. Border width alone = solid border (zeroBorders prefix). Percent translates resolve against node's last box via silkui Tree.lastBounds (bounds() is None while tree dirty). Upstream scrollbar thumbs are unsnapped, color 0x80808099. Wrapped text needs `ui.wrapWith(wrapper)` (declared.silk does it).
- CI runs goldens.py --strict (0 channels over tolerance). Pushing scene fixed in 46decec: upstream CPU scene rasterizes glyphs / snaps quads in layout space then shifts by the translate group (Canvas.shiftX/shiftY), glyph edge area is unrounded, transitions ease with ui-tree's f32 Newton (css Curve.eased). All 21 scenes exact.
- CI gotchas: transform_style must not use makeSystemAllocator (Wasm imports malloc); loom/wasm/build_canvas.sh LLVM imports need tan/log/floor.
- h.child wraps child in a host box (upstream does not), so navigation screens render inline.

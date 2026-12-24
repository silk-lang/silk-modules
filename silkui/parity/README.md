# Chromium tree parity

The [seven upstream cases](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/tools/parity/src/cases.silk) run against the public Silk tree, CSS cascade, layout, runtime and event propagation. The executable emits one JSON object per line. [The driver](check.cjs) translates numeric IDs, listener masks and coordinates to the original browser test format and replays the input with Playwright. [parity.js](parity.js) comes from the original Silk tree tests without changes.

Run from the repository root with Node, Playwright and Chromium available. Set `CHROMIUM` for a path other than `/usr/bin/chromium`.

```sh
mkdir -p build
for b in direct llvm; do
  silk --root . --backend="$b" --cfg allocChecks -O3 -o build/ui-parity silkui/parity/main.silk
  node silkui/parity/check.cjs build/ui-parity
done
```

All seven passed on both backends in Chromium. The comparison checks the exact listener log including targets and bubbling ancestors, the focus target, and every node's border box and scroll offsets within 0.01 CSS pixels. It covers nested clicks, release on another node, non-bubbling pointer enter and leave, wheel scrolling at boundaries, Tab focus, block box spacing and positioned z-index ordering. It uses a 400 by 300 viewport in standards mode.

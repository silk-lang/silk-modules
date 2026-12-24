# Stylesheet comparison

This ports [ui-stylesheet-parity](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/tools/stylesheet-parity) and its [Chromium comparison](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/tests/chrome/stylesheets.mjs). The cases, baseline CSS and diagnostic snapshots are from that revision. The three stylesheets are shared with [the CSS module tests](../../../css/fixtures/).

Run from the repository root with Silk, Node 24, Playwright and Chromium. Set `CHROMIUM` to override `/usr/bin/chromium`.

```sh
sh ui_js/packages/compiler/build.sh direct
(cd ui_js/bench && silk build --target ui-stylesheet-parity --backend=llvm -O3 --cfg allocChecks)
node ui_js/bench/stylesheets/check.cjs
(cd ui_js/bench && silk build --target ui-stylesheet-parity --backend=direct -O3 --cfg allocChecks)
node ui_js/bench/stylesheets/check.cjs --reuse
```

The Silk executable compiles each stylesheet once, resolves declarations and inherited custom properties for the probe path, then computes four rectangles using Silk layout. Run it from the repository root to obtain native case JSON alone. The driver separately audits diagnostics from Silk's Wasm compiler against the upstream snapshots. It normalizes property aliases, trailing spaces and order, and counts unsupported text-box trim, font smoothing and draggable regions that remain in compiled output.

The driver loads all 423 cases in Chromium and forces hover and focus with the DevTools protocol. Tolerances match the upstream comparison at 0.05 CSS pixels for rectangles, 2/255 for premultiplied color channels and 0.02 for other numbers. Use `--capture` to collect only the browser data and diagnostics, or `--reuse` to reuse an existing browser capture after rebuilding Silk. All reports go under `build/js-bench/stylesheets`.

This checks the supplied fixtures under the prescribed horizontal writing mode, fixed probe sizes and empty text boxes. It does not compare text shaping, painting or a full JavaScript application's dynamic invalidations.

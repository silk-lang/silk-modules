# UI renderer fixtures

The native and [browser](../browser/README.md) guests share this package.
Create one 64-pixel atlas with two pages and one-pixel padding. Initialize
`uiFixtures.Tiles` once. The shared glyph, image and coverage ramp provide
both packed CPU texture pages and tightly packed upload bytes. Each call to
`tiles.fixture(&mut scene,index)` clears the retained scene and finishes the
new display list. The fixture indices and dimensions follow
`graphics/modules/ui_renderer/fixtures/src/cases.silk`.

After preparing [Dawn](../../../gpu/README.md), run the tests from this directory.

```sh
(cd tests && silk run --backend=direct -O3)
(cd tests && silk run --backend=llvm -O3)
```

The test renders all 16 scenes on one device in both RGBA and BGRA,
removes row padding, and compares each pixel to the CPU output. Both native
backends passed all 32 readbacks on Chromium SwiftShader. See the browser
README for scene adaptations, thresholds and outstanding differences.

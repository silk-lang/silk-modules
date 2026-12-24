# SVG render test harness

[The native executable](main.silk) ports the file-based [the original Silk SVG renderer CLI](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/svg-render-test-harness). It parses the document with [XML compatibility](../xml_compatibility/), resolves the intrinsic viewport, renders in Silk and writes a straight-alpha RGBA PNG.

Run from the repository root with Silk on PATH or set `SILK` to an absolute compiler path.

```sh
python3 svg/render_harness/check.py --backend direct
python3 svg/render_harness/check.py --backend llvm
build/svg-render-test-harness-direct svg/illustration.svg -o build/art.png --width 512
```

[The smoke test](check.py) compiles with optimization and checks actual output pixels, sizes, views, target selectors, language selection, animation, local files, symlink confinement and errors. The SVG unit tests also include [argument policy cases](tests.silk) adapted from the upstream harness.

Use one input and `-o output.png`. Options take separate values and may occur once. Use `--` before a dash-prefixed input. `--help` and `--version` run alone.

| Option | Effect |
| --- | --- |
| `--width`, `--height`, `--zoom` | Positive output dimensions and scale. A single dimension preserves the intrinsic ratio. The pixel limit is 16 million. |
| `--viewport-width`, `--viewport-height` | Embedding viewport for root percentages and auto sizing. Defaults to 300 by 150. |
| `--time` | Sample a SMIL clock such as `1.5s` or `00:02`. Implies animated mode unless a mode is supplied. |
| `--mode` | `static`, `animated`, `secure-static` or `secure-animated`. Secure modes only accept embedded image data. |
| `--fragment` | Percent-encoded ordinary ID, view ID or SVG view specification, with an optional leading hash. |
| `--language` | User language tag used by systemLanguage and switch selection. |
| `--font-dir` | Read font files in one directory. Otherwise use system discovery for text. |
| `--resources-dir` | Change the permitted file tree. Relative references still resolve against the input directory. |

The default permitted tree is the canonical input directory. The host checks canonical paths and limits local images, feImage and use resources to 256 references, 16 MiB per file and 32 MiB total. It never requests network resources. Use secure modes with untrusted directories. The CLI writes output only after successful parsing, rendering and encoding. Argument errors exit 2, other errors exit 1.

## Original manifests

[The comparison runner](compare.py) reads the upstream manifests in a sibling `modules` checkout. Use `--checkout PATH` for another location and repeat `--suite NAME` to narrow the selection. It runs each input with its specified arguments, checks exit status and output presence, and compares decoded pixels to the rendered reference SVG or literal PNG. Both sides use [the bundled font fixtures](../../fonts/fixtures/). Only the manifest's antialias allowance applies. Any mismatch returns a nonzero exit status.

```sh
python3 svg/render_harness/compare.py build/svg-render-test-harness-direct --suite color --suite css
python3 svg/render_harness/compare.py build/svg-render-test-harness-llvm --report build/render.json
```

Both optimized native backends pass all 663 local manifest cases at the pinned revision. These include 73 painting, 17 structure, 26 color, 90 text, 90 image, 157 filter, 63 animation and 10 malformed-input cases. [Seventy additional source and reference pairs](fixtures.pairs) are bundled here so the native renderer and WebAssembly tests can exercise the new features without a separate checkout.

The runner does not implement a browser. Nested documents cannot request more files, HTML layout in foreignObject is absent, media fragments and some composite SVG view transformations are incomplete, and system font fallback can differ from the original Silk. Reference SVGs use the same renderer, so this check complements the [immediate and retained tests](../tests.silk) and independent pixel assertions in the smoke test.

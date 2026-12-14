# Silk UI automation

Run `vel task ui help` at the repository root. The [dispatcher](tasks.vel)
accepts a final `direct`, `llvm` or `both` for backend-specific groups.
The default command is `check both`.

| Command after `vel task ui` | Coverage |
| --- | --- |
| `check` | Embedded asset freshness, units, package tests, CLI builds and inspector protocols |
| `unit` | Assets, sprites, tree, runtime, transport, host, accessibility and text |
| `packages` | Inspector client/server and JavaScript, window, GPU and canvas consumer projects |
| `tools` | Build the text CLI, inspector CLI and inspector MCP tools |
| `inspector` | Also run the end-to-end Unix socket and loopback TCP inspector tests |
| `browser` | Chromium text, event parity and CPU-versus-WebGPU tree checks |
| `chrome-text` | All original browser text fixtures with the native text CLI |
| `parity` | Seven [browser event, focus, layout and scrolling comparisons](parity/README.md) |
| `tree` | Test asynchronous readback and all eight [WebGPU tree fixtures](browser/README.md) |
| `build-tree` | Compile the browser tree guest only |
| `goldens` | Strict comparison with the four original unscrolled tree PNGs, requiring a sibling `../modules` checkout |
| `native` | Eighteen CPU and GPU [desktop demo](demo/README.md) configurations on Xvfb and both inspector protocols |
| `bench` | Run the SilkUI benchmark |
| `bench-web` | Build and test the [keyed browser benchmark](../ui_bench_web/README.md) |

Use `assets` to check the embedded files without a backend argument.
The explicit `extract-assets`, `generate-photos` and `embed-assets` commands
write files as described in [UI assets](../ui_assets/README.md). Photo
generation requires ImageMagick 7. The default task only verifies assets.

Chromium checks require Node, Playwright and a recent Chromium executable.
Set `CHROMIUM` or `WASM_LD` for nonstandard tool locations. Native demos
require Linux X11, Xvfb (or `XVFB`), a Vulkan driver and the Dawn library
built by `vel task graphics prepare`.

## Visual comparisons

[The text check](browser/text/check.cjs) uses the upstream `cases.json`,
Chromium observer and test fonts. The bold and italic Noto Sans subsets
retain the [SIL Open Font License](browser/text/Noto-LICENSE-OFL.txt).
The other faces reuse matching [font fixtures](../fonts/fixtures).
Both native backends passed all 21 cases and 276 non-whitespace fragments.
The maximum inline discrepancy was 0.058 CSS px and the maximum block
discrepancy was 0.5 CSS px, within the original 0.1 and 0.5 limits.

The [strict PNG check](browser/goldens.mjs) compares CPU bytes from the
guest's initial frame to the original unfiltered RGBA images. Set
`MODULES` to select another modules checkout. It writes
`build/ui-goldens-BACKEND.json` and exits nonzero on any changed pixel.
This check currently reports differences on all four images, especially
text antialiasing and fractional edges. It is an opt-in comparison.
The browser renderer test separately scrolls the inbox by 60.25 pixels
and compares GPU output to Vel's CPU rendering.

The upstream tree-description and inspector goldens, generic browser
application server, automatic CDP input harness and complete CI setup
remain open.

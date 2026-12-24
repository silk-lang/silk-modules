# Graphics, native and gfx tasks

Run `silk task graphics help` at the repository root. [The dispatcher](tasks.silk)
passes the invoking compiler to child builds and stops on the first failure.
With no arguments it runs `check both`. The default check only needs Silk
and Python 3 on Linux. Optional commands keep browsers, SDKs and drivers
out of ordinary package checks.

## Selecting a backend

The following commands accept `direct`, `llvm` or `both` as the last
argument. For example, run `silk task graphics vector llvm`.

| Command after `silk task graphics` | Coverage |
| --- | --- |
| `check` | Verify embedded GPU scene shaders, run vector, meshopt and rounded box tests and six exact original Silk image checks, exercise the gfx example and Metal fallback |
| `vector` | Vector tests and per-scene timing with the same six image checks |
| `jpeg` | Generate four independent JPEGs with Pillow, check baseline and progressive agreement, write per-sample timings to `build/jpeg/{direct,llvm}.json` |
| `native` | Run all five Dawn suites below |
| `pixels` | Native WebGPU RGBA and compute fixtures, shader graph, skinning, mapping and cancellation |
| `scene` | GPU scene composition, filters and pixel checks |
| `ui` | Native UI renderer in RGBA and BGRA against CPU output |
| `gfx` | Native engine packet, Loom component tests and examples, SVG integration |
| `gfx3d` | Embedded shaders, tests that draw and compare pixels, the examples of [gfx3d](../gfx3d/), and a window in Xvfb with keys, mouse and resizing |
| `x11` | Authenticated 24-bit Xvfb, independent RGBA capture, platform input and canvas tests, WebGPU swapchain readback and resize |
| `demo-smoke` | Run all five 3D demo modes in Xvfb, read pixels from two presented frames per window and inject a click |
| `browser` | All three Chromium suites below |
| `window-browser` | WebAssembly JSPI window lifecycle and canvas teardown |
| `renderer` | All 32 browser WebGPU comparisons against CPU output |
| `scene-browser` | The 100 upstream GPU scene and filter comparisons on browser WebGPU, from the native suite built for wasm32 |

For custom inputs run
`python3 graphics/bench/jpeg.py llvm input.jpg --samples 5 --iterations 10 --warmup 2 --output report.json`.
Pillow is only required for generation. The [codec notes](../codec/JPEG.md)
explain timing boundaries and reference comparisons. The [vector benchmark](vector/bench)
also supports a sibling original Silk executable. Use the same CPU affinity, inputs and
build settings on an idle host when comparing timings.

## Preparing optional tools

* `silk task graphics prepare` downloads and verifies the pinned x86-64 Linux
  Dawn release and builds the local C bridge using curl, sha256sum, tar,
  cc and c++. Run once before native, X11 or demo checks. Use a Vulkan
  driver or point `VK_DRIVER_FILES` at a SwiftShader ICD manifest.
* X11 checks use `libX11.so.6`, a C compiler and ar. Set `XVFB`, `CC`
  or `AR` to choose other programs. [The display runner](../gpu/task_x11/check.py)
  allocates a private display with TCP disabled and a temporary Xauthority
  file. [The owned wrapper](../gpu/task_x11/lib.silk) uses the upstream
  task-x11 C source to read the test window through a second connection.
* Browser checks need Node, Playwright, Chromium with JSPI and WebGPU, and
  wasm-ld for LLVM. Set `CHROMIUM` or `WASM_LD` as needed. [The shared
  runner](../gpu/task_browser/runner.cjs) closes Chromium on completion,
  crash, error or timeout. Window, renderer and scene suites each serve an
  explicit set of local resources through Playwright interception.
* `silk task graphics wasm` runs the [WebGL host tests](../gfx/webgl/README.md), then rebuilds all four [gfx WebAssembly profiles](../gfx/wasm/README.md)
  with both compilers and compares readbacks. First run
  `npm ci --prefix gfx/wasm --ignore-scripts` using Node 24.
* `silk task graphics shaders` checks the generated [GPU scene shaders](gpu_scene/shaders).
  Run `silk task graphics embed` after editing their WGSL.
* `silk task graphics metal` checks [Metal](../gpu/metal/README.md) declarations,
  layouts, objects and fallback packages. On macOS use
  `python3 gpu/metal/check.py --hardware` for the SDK and device tests.
* For [native platform windows](../window/bridge/README.md) select `window`
  for Linux with X11 and Wayland development libraries, `windows` for
  Win32, `apple-objects` for Darwin object generation or `appkit` on macOS.
  Cross-compilation does not exercise hardware or the desktop runtime.
* `silk task graphics demo hybrid` starts the [Loom 3D launcher](../gfx/loom/README.md)
  on the current X11 display.

## Remaining automation

These task groups cover the local Silk artifacts. CI toolchain provisioning,
DXC and GLFW installation, Windows runtime deployment, artifact discovery,
the original Silk browser CDP transport, all codec metadata and PNG fixture writers,
Callgrind reports, additional WGSL generators and automatic baseline
replacement remain outside this dispatcher.

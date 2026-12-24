# JavaScript UI benchmarks

The three JS targets port [the JS benchmark suite](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/bench) including its React app, Chromium comparison, Linux process sampler and XTest driver. They use the [Silk bridge](../), [retained tree](../../silkui/) and the same [Node adapter](../node/) as the X11 host. The frames target can also run the [embedded VM](../../silkjs/) directly.

## Build and smoke tests

Use Linux, Node 24, npm and the configured Silk compiler. Prepare [the pinned npm workspace](../packages/) and build the two comparison bundles from the silk-modules root.

```sh
silk task ui-packages ../modules
node ui_js/bench/build.mjs build/ui-packages/f*/js/node_modules
sh ui_js/bench/check.sh direct
sh ui_js/bench/check.sh llvm
```

Set `SILK` to choose another compiler executable. The build reuses the installed modules through a symlink and generates the bundles and the Silk stylesheet under `build/js-bench/dist`. The checks compile those targets with `-O3 --cfg allocChecks` and enable `UI_BENCH_QUICK=1`. This shortens each animation phase to 12 frames, each computed loop to five operations and each scroll test to three frames. It skips memory sampling pauses. Use normal runs for measurements.

For the Chromium comparison install Playwright with an accessible `chromium` executable. Set `CHROMIUM` if it is outside `/usr/bin`. The script serves local files through Playwright routing. It clicks ten times, types into the controlled input and verifies the last row. The optional second page runs eight computed style loops. Allow additional time for 7,000 forced layouts.

```sh
node ui_js/bench/browser-tests.cjs --computed
```

## Full trials

Run from the repository root after the checks, or build the chosen target from `ui_js/bench` with `silk build --target NAME --backend=llvm -O3`. Rebuilding with another backend replaces the target binary.

```sh
out=ui_js/bench/.silk-cache/out
"$out/ui-js-bench-frames" ui_js/examples/demo.js
"$out/ui-js-bench-frames" ui_js/examples/demo.js --embedded
"$out/ui-js-bench-computed"
NODE_OPTIONS=--expose-gc "$out/ui-js-bench-headless" build/js-bench/dist/silk/app.js
```

- **Frames** measures 120 idle, 120 pointer motion and 120 motion-plus-click frames at synthetic 60 Hz. The retained tree resolves the target before dispatch. The demo check verifies the first click changes the retained text. The direct VM option works with SilkJS-compatible scripts. It collects between turns every ten frames and counts collection in the JS time.
- **Computed** runs seven samples of 1,000 operations per loop, reporting the median minus empty-loop time. The workload covers scoped CSS, odd and even selectors, inherited properties, resolved lengths, geometry, hit tests and scrolling. It also compares 300 scroll frames with and without observation of 1,000 targets. We specify two 400 px columns and explicit flex display so the list remains visible. We rotate written heights between samples in both Silk and Chromium so repeated assignments still trigger layout. The browser comparison averages ten iterations per sample for cheap reads to reduce timer rounding.
- **Headless** measures the React counter at 400 × 300, verifies ten successive label updates and checks the final retained label after adding 1,000 rows. It pauses for process sampling. Use `--expose-gc` to request a V8 collection and read JS heap size again.

The default mode runs JS in Node. Timing includes scheduling and communication with the Silk host. The reported mutation and layout durations cover only the corresponding Silk work. The rest of the elapsed time includes application code, serialization, pipe transfers and request handling. These three targets use 4,096 node slots. They measure retained tree layout without painting or native font shaping. The mutation log is append-only. JS heap statistics exclude the Silk process and Node's native allocations. Neither the isolated trial timings nor the Chromium comparison establish performance parity with upstream Silk.

## Linux process measurements

```sh
node ui_js/bench/run.mjs --only ui-js-headless --runs 3 --cold-runs 0 \
  --json build/js-bench/results.json --markdown build/js-bench/results.md
(cd ui_js/node/window && silk build --target window --backend=llvm -O3)
node ui_js/bench/run.mjs --only ui-js,ui-js-headless,node --runs 3 --cold-runs 1
```

The desktop trial requires Xvfb with `-displayfd`, Python 3, libX11 and libXtst. The driver always uses a private display. It locates the application by title and uses one XTest connection to click it. Desktop frame markers come from the app after two animation frames. The headless driver reports completion after the corresponding retained frame. The sampler reads the process tree from `/proc`, reports peak RSS, PSS and idle CPU, and includes the runtime and JS adapter files in shipped bytes. Sizes use decimal MB. Cold trials request per-file eviction through GNU dd. Cache eviction is best effort. The driver skips unbuilt executables.

To test the full npm core's numeric geometry and observer callbacks separately on an Xvfb display, run the following from the root with a built window target. The test verifies hit targets, scroll offsets, computed opacity, intersection thresholds and resize delivery.

```sh
(cd ui_js/node/window && .silk-cache/out/window ../../../build/js-bench/npm-check.mjs --npm-core)
```

Pass `../modules/silk-ui/modules/js/bench` as a second path to `build.mjs` to stage the optional upstream Electron and Tauri comparison shells alongside the web bundle. Their own build tools and dependencies are separate. The driver looks for `build/js-bench/electron/node_modules/electron/dist/electron` and `build/js-bench/tauri/target/release/bench-counter-tauri`. Use `--app starter` to measure the prepared React starter or `--starter PATH` to select another starter directory. The Tauri baseline is untested.

## React comparisons and conditional exports

After preparing the workspace and running `build.mjs`, stage the upstream Electron counter, React starter, Vite conditional fixture and xbench comparison apps. Use a matching [Silk UI tree](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui). Everything builds under `build/js-bench`. The two xbench builds use the original React source and Vite configs. The Silk UI build uses Silk's stylesheet compiler.

```sh
node ui_js/bench/comparisons.mjs ../modules/silk-ui/xbench feed-12 churn-12
(cd ui_js/node && silk run --target node -- ../../build/js-bench/conditional/app.js --headless ../../build/js-bench/conditional/check.script)
node ui_js/bench/xbench.mjs headless feed-12
node ui_js/bench/xbench.mjs headless churn-12
node ui_js/bench/xbench.mjs silk feed-12
```

The conditional test checks Vite's portable export during bundling and again in a mounted Silk app. The original fixture tests compilation only. For the live check we wrap the root text in a box because the retained tree requires a container.

Build the frames and window targets first. The desktop trials use a private Xvfb display. The headless driver advances a synthetic 120 Hz clock for timers and frame callbacks, applies mutations and reads Silk layout without painting. Set `UI_BENCH_NODES` to change the headless capacity from 4,096 to at most 65,536. The xbench wrapper checks the original XB markers for completion. Set `XB_TIMEOUT_MS` to override the 180 second timeout.

Electron is an optional comparison runtime. Install the upstream app's dependencies or set `ELECTRON_DIST` to an existing compatible distribution.

```sh
(cd build/js-bench/xbench/apps/electron && npm ci)
export ELECTRON_DIST="$PWD/build/js-bench/xbench/apps/electron/node_modules/electron/dist"
node ui_js/bench/xbench.mjs electron feed-12
node ui_js/bench/run.mjs --only electron --runs 1 --cold-runs 0
node ui_js/bench/run.mjs --app starter --only electron --runs 1 --cold-runs 0
```

The small feed completed on headless Silk, X11 Silk and Electron. The churn scene was checked headlessly. These checks cover app execution, including the feed scroll and sweep, without comparing screenshots or establishing throughput on larger scenes. Input and WebGPU scenes remain unverified.

See the [stylesheet comparison](stylesheets/) for Chromium checks covering 423 upstream CSS cases.

## Restyle and feed

`ui-restyle-bench` ports [the retained tree benchmark](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tree/tools/restyle-bench). Place the matching modules checkout at `../modules` or specify alternate fixture directories with `--fixtures DIR` and `--xbench DIR`. Both modes use a single Silk executable. The page needs Node 24 and no npm installation. The feed runs entirely in Silk.

```sh
(cd ui_js/bench && silk build --target ui-restyle-bench --backend=llvm -O3 --cfg allocChecks)
out=ui_js/bench/.silk-cache/out/ui-restyle-bench
"$out" --runs 2
"$out" --case sidebar --runs 10
"$out" --feed --cards 20 --verify-parallel
"$out" --feed --verify-parallel
```

[The page workload](restyle.mjs) uses the upstream T3 page tree and its 621 KB CSS file at 1280 × 800. Each operation mutates the tree, flushes layout twice and requests a retained frame. The cases are `type`, `sidebar`, `panel`, `menu`, `scroll`, `hover` and `mount`. By default each runs 41 times. `UI_BENCH_QUICK=1` reduces that to two. The default 24,576 node slots allow 41 mounts of the page. With more mounts, set `UI_BENCH_NODES` up to 65,536. The CLI reports end-to-end medians and Silk apply and layout time, plus total `compute_ns` for one selected case. Each case must reproduce the same box geometry, scroll offsets, display modes, text and hashes of matched declarations after a full restyle. The page uses direct hover targets. It excludes painting, transitions, font shaping and the upstream engine's internal work counters. Attribute mutations still trigger a full style walk.

[The feed](feed.silk) reads the original 3,000-card xbench corpus, its class stylesheet and all four bundled fonts. It builds a 1040 × 720 Silk tree without the Node protocol's 16-bit ID limit. The benchmark resolves the fixed scene's classes once, shapes text with Inter and JetBrains Mono and computes layout. Three engine workers and the caller can shape independent text runs. `--verify-parallel` recomputes serially and checks the same digest of text, fragment positions, styles and boxes. Set `SILK_UI_SERIAL_ENGINE=1` to run only the serial path. Use `--cards N` to reduce the corpus. This is a layout and shaping benchmark. Text is measured per run at the card content width, so it does not establish exact inline wrapping parity or compare rendered pixels.

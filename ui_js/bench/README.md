# JavaScript UI benchmarks

The three Vel targets port [the JS benchmark suite](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/js/bench) including its React app, Chromium comparison, Linux process sampler and XTest driver. They use the [Vel bridge](../), [retained tree](../../silkui/) and the same [Node adapter](../node/) as the X11 host. The frames target can also run the [embedded VM](../../silkjs/) directly.

## Build and smoke tests

Use Linux, Node 24, npm and the configured Vel compiler. Prepare [the pinned npm workspace](../packages/) and build the two comparison bundles from the vel-modules root.

```sh
vel task ui-packages ../modules
node ui_js/bench/build.mjs build/ui-packages/f*/js/node_modules
sh ui_js/bench/check.sh direct
sh ui_js/bench/check.sh llvm
```

Set `VEL` to choose another compiler executable. The build reuses the installed modules through a symlink and generates the bundles and the Vel stylesheet under `build/js-bench/dist`. The checks compile all targets with `-O3 --cfg allocChecks` and enable `UI_BENCH_QUICK=1`. This shortens each animation phase to 12 frames, each computed loop to five operations and each scroll test to three frames. It skips memory sampling pauses. Use normal runs for measurements.

For the Chromium comparison install Playwright with an accessible `chromium` executable. Set `CHROMIUM` if it is outside `/usr/bin`. The script serves local files through Playwright routing. It clicks ten times, types into the controlled input and verifies the last row. The optional second page runs eight computed style loops. Allow additional time for 7,000 forced layouts.

```sh
node ui_js/bench/browser-tests.cjs --computed
```

## Full trials

Run from the repository root after the checks, or build the chosen target from `ui_js/bench` with `vel build --target NAME --backend=llvm -O3`. Rebuilding with another backend replaces the target binary.

```sh
out=ui_js/bench/.vel-cache/out
"$out/ui-js-bench-frames" ui_js/examples/demo.js
"$out/ui-js-bench-frames" ui_js/examples/demo.js --embedded
"$out/ui-js-bench-computed"
NODE_OPTIONS=--expose-gc "$out/ui-js-bench-headless" build/js-bench/dist/silk/app.js
```

- **Frames** measures 120 idle, 120 pointer motion and 120 motion-plus-click frames at synthetic 60 Hz. The retained tree resolves the target before dispatch. The demo check verifies the first click changes the retained text. The direct VM option works with SilkJS-compatible scripts. It collects between turns every ten frames and counts collection in the JS time.
- **Computed** runs seven samples of 1,000 operations per loop, reporting the median minus empty-loop time. The workload covers scoped CSS, odd and even selectors, inherited properties, resolved lengths, geometry, hit tests and scrolling. It also compares 300 scroll frames with and without observation of 1,000 targets. We specify two 400 px columns and explicit flex display so the list remains visible. We rotate written heights between samples in both Vel and Chromium so repeated assignments still trigger layout. The browser comparison averages ten iterations per sample for cheap reads to reduce timer rounding.
- **Headless** measures the React counter at 400 × 300, verifies ten successive label updates and checks the final retained label after adding 1,000 rows. It pauses for process sampling. Use `--expose-gc` to request a V8 collection and read JS heap size again.

The default mode runs JS in Node. Timing includes scheduling and communication with the Vel host. The reported mutation and layout durations cover only the corresponding Vel work. The rest of the elapsed time includes application code, serialization, pipe transfers and request handling. These three targets use 4,096 node slots. They measure retained tree layout without painting or native font shaping. The mutation log is append-only. JS heap statistics exclude the Vel process and Node's native allocations. Neither the isolated trial timings nor the Chromium comparison establish performance parity with upstream Silk.

## Linux process measurements

```sh
node ui_js/bench/run.mjs --only ui-js-headless --runs 3 --cold-runs 0 \
  --json build/js-bench/results.json --markdown build/js-bench/results.md
(cd ui_js/node/window && vel build --target window --backend=llvm -O3)
node ui_js/bench/run.mjs --only ui-js,ui-js-headless,node --runs 3 --cold-runs 1
```

The desktop trial requires Xvfb with `-displayfd`, Python 3, libX11 and libXtst. The driver always uses a private display. It locates the application by title and uses one XTest connection to click it. Desktop frame markers come from the app after two animation frames. The headless driver reports completion after the corresponding retained frame. The sampler reads the process tree from `/proc`, reports peak RSS, PSS and idle CPU, and includes the runtime and JS adapter files in shipped bytes. Sizes use decimal MB. Cold trials request per-file eviction through GNU dd. Cache eviction is best effort. The driver skips unbuilt executables.

To test the full npm core's numeric geometry and observer callbacks separately on an Xvfb display, run the following from the root with a built window target. The test verifies hit targets, scroll offsets, computed opacity, intersection thresholds and resize delivery.

```sh
(cd ui_js/node/window && .vel-cache/out/window ../../../build/js-bench/npm-check.mjs --npm-core)
```

Pass `../modules/silk-ui/modules/js/bench` as a second path to `build.mjs` to stage the optional upstream Electron and Tauri comparison shells alongside the web bundle. Their own build tools and dependencies are separate. The driver looks for `build/js-bench/electron/node_modules/electron/dist/electron` and `build/js-bench/tauri/target/release/bench-counter-tauri`. Use `--app starter` to measure the prepared React starter or `--starter PATH` to select another starter directory. These optional baselines were not part of the Vel smoke tests.

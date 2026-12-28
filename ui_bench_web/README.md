# ui-bench-web

The Silk port of the keyed Silk UI entry for [js-framework-benchmark](https://github.com/krausest/js-framework-benchmark) uses Loom's runtime, Wasm page and original DOM host. Both modes use real HTML controls and table elements. The default browser host runs the program in a worker. With prerendering enabled the host adopts the generated HTML on the main thread.

Run from the silk-modules root with `silk` on PATH or set `SILK` to the compiler executable. The build script uses the Silk tasks `loom-imports` and `ui-bench-page` to prepare the guest and assemble the HTML. The browser test needs Node, Playwright and Chromium, with `CHROMIUM` pointing to the executable if it is outside `/usr/bin`.

```sh
sh ui_bench_web/build.sh
node ui_bench_web/tests.cjs
BACKEND=llvm PRERENDER=1 OPTIMIZATION=size WASM_LD=wasm-ld-19 sh ui_bench_web/build.sh
node ui_bench_web/tests.cjs build/wasm/llvm/bench-web
node ui_bench_web/guest-tests.mjs build/wasm/direct/bench-web/dist/bench.wasm build/wasm/llvm/bench-web/dist/bench.wasm
```

To install the entry in an existing benchmark checkout, pass the checkout directory. This writes `frameworks/keyed/silk-ui`, including the npm package metadata, HTML, DOM host and Wasm module. Use the benchmark's server to supply `/css/currentStyle.css`. The local tests use a blank stylesheet to isolate behavior. Their timings include browser and test harness overhead.

```sh
sh ui_bench_web/build.sh /path/to/js-framework-benchmark
```

The six controls create 1,000 or 10,000 rows, append 1,000 rows, update every tenth row, clear the table and swap rows 2 and 999. Clicking a label changes the selected row. Clicking its remove icon destroys the keyed subtree. Row IDs and label generation continue across clears. Slots are reused on a reset only after the previous rows are destroyed.

The runtime encodes each row as three word indices and an update count alongside the slot. The first row supplies a DOM template. Later rows clone it with new ID and label text. Selection and swap touch at most two nodes. The browser checks DOM identity across moves, correct labels, selection, removal, updates and repeated 10,000-row runs. The guest tests compare wire digests, bound mutation sizes and check for heap growth during 11,000 selections. Capacity is limited by the shared Loom Wasm heap of 4 MiB. The benchmark workload fits, but unrestricted appending or indefinitely growing labels can exhaust it.

## Native profile

With no arguments the native driver creates 1,000 rows and performs 200 selections through the same runtime and batch encoder. The `shell` argument prints the first view for prerendering.

```sh
silk --root . --backend=direct -O3 -o /tmp/ui-bench-web-direct ui_bench_web/main.silk
silk --root . --backend=llvm -O3 -o /tmp/ui-bench-web-llvm ui_bench_web/main.silk
/tmp/ui-bench-web-direct shell
python3 ui_bench_web/compare.py /tmp/ui-bench-web-direct /tmp/ui-bench-web-llvm
```

Pass a native original Silk release build of `silk-ui/modules/bench/web` to the comparison script as another executable. The script compares the shell's tag structure, public classes, IDs and text. It runs five warmups then 35 measured trials in shuffled order and prints elapsed median and quartiles. This times end-to-end startup and the native profile, including the Silk implementation's specialized row updates. Browser paint and the benchmark project's complete WebDriver suite require separate measurements.

#!/bin/sh
# From the silk-modules root, after building the counter bundles.
set -eu
backend=${1:-direct}
silk=$(command -v "${SILK:-silk}")
case "$silk" in /*) ;; *) silk="$PWD/$silk" ;; esac
cd ui_js/bench
export UI_BENCH_QUICK=1
for mode in headless frames computed; do
  target=ui-js-bench-$mode
  "$silk" build --target "$target" --backend="$backend" -O3 --cfg allocChecks
  case "$mode" in
    headless) NODE_OPTIONS=--expose-gc ".silk-cache/out/$target" ../../build/js-bench/dist/silk/app.js ;;
    frames)
      ".silk-cache/out/$target" ../examples/demo.js
      ".silk-cache/out/$target" ../examples/demo.js --embedded
      ;;
    computed) ".silk-cache/out/$target" ;;
  esac
done

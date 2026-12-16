#!/bin/sh
# From the vel-modules root, after building the counter bundles.
set -eu
backend=${1:-direct}
vel=$(command -v "${VEL:-vel}")
case "$vel" in /*) ;; *) vel="$PWD/$vel" ;; esac
cd ui_js/bench
export UI_BENCH_QUICK=1
for mode in headless frames computed; do
  target=ui-js-bench-$mode
  "$vel" build --target "$target" --backend="$backend" -O3 --cfg allocChecks
  case "$mode" in
    headless) NODE_OPTIONS=--expose-gc ".vel-cache/out/$target" ../../build/js-bench/dist/silk/app.js ;;
    frames)
      ".vel-cache/out/$target" ../examples/demo.js
      ".vel-cache/out/$target" ../examples/demo.js --embedded
      ;;
    computed) ".vel-cache/out/$target" ;;
  esac
done

#!/bin/sh
set -eu
backend=${1:-direct}
docs=${2:-../modules/silk-ui/docs}
base=build/wasm/$backend
src=loom/guide
sh "$src/build.sh" "$backend"
node "$src/shots.cjs" "$backend"
"${SILK:-silk}" --root . --backend="$backend" -O3 -o "$base/render-guide" "$src/site/render.silk"
node "$src/site/build.cjs" "$backend" "$docs"

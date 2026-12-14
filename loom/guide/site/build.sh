#!/bin/sh
set -eu
backend=${1:-direct}
docs=${2:-../modules/silk-ui/docs}
base=build/wasm/$backend
src=loom/guide
sh "$src/build.sh" "$backend"
node "$src/shots.cjs" "$backend"
"${VEL:-vel}" --root . --backend="$backend" -O3 -o "$base/render-guide" "$src/site/render.vel"
node "$src/site/build.cjs" "$backend" "$docs"

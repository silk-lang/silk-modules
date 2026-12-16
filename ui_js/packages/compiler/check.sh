#!/bin/sh
set -eu
cd "$(dirname "$0")/../../.."
entry=ui_js/packages/compiler
backend=${1:-direct}
sh "$entry/build.sh" "$backend"
out=build/wasm/$backend
VEL_CSS_WASM="$out/css.wasm" node "$entry/test.mjs" "$out/css-app.vcs"
"${VEL:-vel}" --root . --backend="$backend" -O3 -o "$out/css-native" "$entry/native.vel"
(cd "$out" && ./css-native)
echo "$backend native VCS1 replay passed"

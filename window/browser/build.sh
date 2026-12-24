#!/bin/sh
set -eu
silk=${SILK:-silk}
backend=${1:-direct}
out=build/wasm/$backend
src=window/bridge/smoke.silk
mkdir -p "$out"
case "$backend" in
  direct|llvm)
    "$silk" --backend="$backend" --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/window.wasm" "$src"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
echo "$out/window.wasm"

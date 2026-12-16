#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${1:-direct}
out=build/wasm/$backend
src=window/bridge/smoke.vel
mkdir -p "$out"
case "$backend" in
  direct|llvm)
    "$vel" --backend="$backend" --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/window.wasm" "$src"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
echo "$out/window.wasm"

#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${1:-direct}
out=build/wasm/$backend
src=window/bridge/smoke.vel
mkdir -p "$out"
case "$backend" in
  direct)
    "$vel" --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/window.wasm" "$src"
    ;;
  llvm)
    units=$(mktemp -d "$out/window.XXXXXX")
    trap 'rm -rf "$units"' EXIT
    "$vel" --backend=llvm --target wasm32-unknown-unknown -O3 -c -o "$units/entry.o" "$src"
    "${WASM_LD:-wasm-ld}" --no-entry --export=smoke_main --allow-undefined-file=window/bridge/imports.txt \
      --strip-all -z stack-size=1048576 "$units"/entry.o.units/*.o -o "$out/window.wasm"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
echo "$out/window.wasm"

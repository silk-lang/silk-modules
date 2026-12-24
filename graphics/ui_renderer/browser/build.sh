#!/bin/sh
# Build a browser comparison guest from the silk-modules repository root.
set -eu
silk=${SILK:-silk}
case ${1:-} in
  tree) guest=ui_tree; entry=silkui/browser/main.silk ;;
  renderer) guest=ui_renderer; entry=graphics/ui_renderer/browser/smoke.silk ;;
  *) echo 'usage: sh graphics/ui_renderer/browser/build.sh tree|renderer [direct|llvm]' >&2; exit 2 ;;
esac
backend=${2:-direct}
out=build/wasm/$backend
mkdir -p "$out"
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/$guest.wasm" "$entry"
    ;;
  llvm)
    units=$(mktemp -d "$out/$guest.XXXXXX")
    trap 'rm -rf "$units"' EXIT
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$units/entry.o" "$entry"
    "${WASM_LD:-wasm-ld}" --no-entry --export=sample_start --export=sample_poll --export=sample_drop --export-if-defined=golden_start \
      --allow-undefined-file=fonts/wasm/imports.txt --strip-all -z stack-size=16777216 \
      "$units"/entry.o.units/*.o -o "$out/$guest.wasm"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
echo "$out/$guest.wasm"

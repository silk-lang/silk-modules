#!/bin/sh
# Build a browser comparison guest from the vel-modules repository root.
set -eu
vel=${VEL:-vel}
case ${1:-} in
  tree) guest=ui_tree; entry=silkui/browser/main.vel ;;
  renderer) guest=ui_renderer; entry=graphics/ui_renderer/browser/smoke.vel ;;
  *) echo 'usage: sh graphics/ui_renderer/browser/build.sh tree|renderer [direct|llvm]' >&2; exit 2 ;;
esac
backend=${2:-direct}
out=build/wasm/$backend
mkdir -p "$out"
case "$backend" in
  direct)
    "$vel" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/$guest.wasm" "$entry"
    ;;
  llvm)
    units=$(mktemp -d "$out/$guest.XXXXXX")
    trap 'rm -rf "$units"' EXIT
    "$vel" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$units/entry.o" "$entry"
    "${WASM_LD:-wasm-ld}" --no-entry --export=sample_start --export=sample_poll --export=sample_drop --export-if-defined=golden_start \
      --allow-undefined-file=fonts/wasm/imports.txt --strip-all -z stack-size=16777216 \
      "$units"/entry.o.units/*.o -o "$out/$guest.wasm"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
echo "$out/$guest.wasm"

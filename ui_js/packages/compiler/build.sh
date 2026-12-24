#!/bin/sh
# Build the synchronous stylesheet compiler from the Silk modules checkout.
set -eu
cd "$(dirname "$0")/../../.."
silk=${SILK:-silk}
backend=${1:-direct}
entry=ui_js/packages/compiler
case "$backend" in
  direct|llvm) ;;
  *) echo 'usage: sh ui_js/packages/compiler/build.sh [direct|llvm]' >&2; exit 2 ;;
esac
out=build/wasm/$backend
mkdir -p "$out"
dir=$(mktemp -d "$out/css.XXXXXX")
trap 'rm -rf "$dir"' EXIT
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$dir/css.wasm" "$entry/main.silk"
    ;;
  llvm)
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$entry/main.silk"
    "${WASM_LD:-wasm-ld}" --no-entry --export=compile_stylesheet --export=rewrite_stylesheet --export-memory \
      --allow-undefined-file="$entry/imports.txt" --strip-all -z stack-size=1048576 \
      "$dir"/entry.o.units/*.o -o "$dir/css.wasm"
    ;;
esac
mv -f "$dir/css.wasm" "$out/css.wasm"
echo "$out/css.wasm"

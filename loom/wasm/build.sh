#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${1:-direct}
out=build/wasm/$backend
src=loom/wasm
guest=$out/loom-dom.wasm
mkdir -p "$out"
case "$backend" in
  direct)
    "$vel" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$guest" "$src/dom.vel"
    ;;
  llvm)
    dir=$(mktemp -d "$out/loom-dom.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$vel" --root . --backend=llvm --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$src/dom.vel"
    printf 'apply\nmeasure\nnavigate\n' >"$dir/imports.txt"
    "${WASM_LD:-wasm-ld}" --no-entry --export=silk_ui_open --export=silk_ui_call \
      --export=silk_ui_close --export=silk_ui_heap --allow-undefined-file="$dir/imports.txt" \
      --strip-all -z stack-size=1048576 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'usage: sh loom/wasm/build.sh direct|llvm' >&2; exit 2 ;;
esac
node "$src/imports.mjs" "$guest"
cp "$src/web/silk-ui-dom.js" "$src/web/app.css" "$src/web/theme.css" "$src/web/loom-dom.html" "$out/"
echo "$guest"

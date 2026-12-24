#!/bin/sh
set -eu
silk=${SILK:-silk}
backend=${1:-direct}
out=build/wasm/$backend
src=loom/wasm
case ${2:-dom} in
  dom) entry=dom; name=loom-dom ;;
  feed) entry=feed; name=loom-feed ;;
  *) echo 'usage: sh loom/wasm/build.sh direct|llvm [dom|feed]' >&2; exit 2 ;;
esac
guest=$out/$name.wasm
mkdir -p "$out"
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$guest" "$src/$entry.silk"
    ;;
  llvm)
    dir=$(mktemp -d "$out/loom-dom.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$src/$entry.silk"
    printf 'apply\nmeasure\nnavigate\n' >"$dir/imports.txt"
    "${WASM_LD:-wasm-ld}" --no-entry --export=silk_ui_open --export=silk_ui_call \
      --export=silk_ui_close --export=silk_ui_heap --allow-undefined-file="$dir/imports.txt" \
      --strip-all -z stack-size=1048576 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'usage: sh loom/wasm/build.sh direct|llvm' >&2; exit 2 ;;
esac
node "$src/imports.mjs" "$guest"
cp "$src/web/silk-ui-dom.js" "$src/web/app.css" "$src/web/theme.css" "$src/web/$name.html" "$out/"
echo "$guest"

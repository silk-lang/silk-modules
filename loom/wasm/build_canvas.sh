#!/bin/sh
set -eu
silk=${SILK:-silk}
backend=${1:-direct}
out=build/wasm/$backend
src=loom/wasm
guest=$out/loom-canvas.wasm
mkdir -p "$out"
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports --cfg guestHeap \
      -O3 -o "$guest" "$src/canvas.silk"
    ;;
  llvm)
    dir=$(mktemp -d "$out/loom-canvas.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown --cfg guestHeap -O3 -c \
      -o "$dir/entry.o" "$src/canvas.silk"
    printf 'draw\nsqrt\ncbrt\nsin\ncos\ntan\nlog\nfloor\ntrunc\natan2\npow\nfabs\nexp\nlogf\nfmod\n' >"$dir/imports.txt"
    exports=$(awk '/^export fn/{split($3,fn,"[(]");print "--export="fn[1]}' "$src/canvas.silk")
    "${WASM_LD:-wasm-ld}" --no-entry $exports --allow-undefined-file="$dir/imports.txt" \
      --strip-all -z stack-size=2097152 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'usage: sh loom/wasm/build_canvas.sh direct|llvm' >&2; exit 2 ;;
esac
cp "$src/web/loom-canvas.mjs" "$src/web/app.css" "$src/web/theme.css" "$src/web/loom-canvas.html" "$out/"
echo "$guest"

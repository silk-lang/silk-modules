#!/bin/sh
# Run from the silk-modules root, optionally passing a js-framework-benchmark checkout.
set -eu
silk=${SILK:-silk}
backend=${BACKEND:-direct}
case "${OPTIMIZATION:-speed}" in
  size) opt=-Os ;;
  speed) opt=-O3 ;;
  *) echo 'OPTIMIZATION must be speed or size' >&2; exit 2 ;;
esac
out=build/wasm/$backend/bench-web
if [ "$#" -gt 0 ]; then
  test "$#" -eq 1 && test -d "$1" || { echo 'Pass a benchmark checkout directory' >&2; exit 2; }
  out=$1/frameworks/keyed/silk-ui
fi
src=ui_bench_web
mkdir -p "$out/dist"
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
guest=$dir/bench.wasm
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      "$opt" -o "$guest" "$src/dom.silk"
    ;;
  llvm)
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown "$opt" -c \
      -o "$dir/entry.o" "$src/dom.silk"
    printf 'apply\nmeasure\nnavigate\n' >"$dir/imports.txt"
    "${WASM_LD:-wasm-ld}" --no-entry --export=silk_ui_open --export=silk_ui_call \
      --export=silk_ui_close --export=silk_ui_heap --allow-undefined-file="$dir/imports.txt" \
      --strip-all -z stack-size=262144 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'BACKEND must be direct or llvm' >&2; exit 2 ;;
esac
node loom/wasm/imports.mjs "$guest"
: >"$dir/shell"
if [ "${PRERENDER:-0}" = 1 ]; then
  "$silk" --root . --backend="$backend" -O2 -o "$dir/ui-bench-web" "$src/main.silk"
  "$dir/ui-bench-web" shell >"$dir/shell"
fi
node - "$src/page/index.html" "$dir/shell" "$out/index.html" <<'JS'
const fs = require('node:fs');
const [page,shell,out] = process.argv.slice(2);
fs.writeFileSync(out,fs.readFileSync(page,'utf8').replace('<!--shell-->',() => fs.readFileSync(shell,'utf8')));
JS
cp "$src/page/package.json" "$src/page/package-lock.json" "$out/"
cp "$guest" loom/wasm/web/silk-ui-dom.js "$out/dist/"
echo "$out"

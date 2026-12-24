#!/bin/sh
set -eu
silk=${SILK:-silk}
backend=${1:-direct}
out=build/wasm/$backend/guide
src=loom/guide
guest=$out/guide.wasm
mkdir -p "$out"
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown -O3 -o "$guest" "$src/app.silk"
    ;;
  llvm)
    dir=$(mktemp -d "$out/guide.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$src/app.silk"
    exports=$(awk '/^export fn/{split($3,fn,"[(]");print "--export="fn[1]}' "$src/app.silk")
    "${WASM_LD:-wasm-ld}" --no-entry $exports --strip-all -z stack-size=1048576 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'usage: sh loom/guide/build.sh direct|llvm' >&2; exit 2 ;;
esac
cp -R "$src"/assets/* "$out/"
cp "$src"/*.mjs "$src"/*.css "$src"/index.html "$out/"
# The window examples on WebGPU canvases (window.html, native/web.silk), with
# the browser window host they run in.
(cd "$src/native" && "$silk" build --target loom-guide-web --backend="$backend" -O3)
cp "$src/native/.silk-cache/out/loom-guide-web" "$out/guide-window.wasm"
cp "$src/window.html" silkui/web/app-host.mjs window/browser/window-host.js window/browser/imports.js window/browser/keys.js "$out/"
echo "$guest"
mkdir -p "$out/live"
sed 's|<head>|<head><base href="../">|' "$src/index.html" >"$out/live/index.html"

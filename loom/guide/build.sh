#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${1:-direct}
out=build/wasm/$backend/guide
src=loom/guide
guest=$out/guide.wasm
mkdir -p "$out"
case "$backend" in
  direct)
    "$vel" --root . --backend=direct --target wasm32-unknown-unknown -O3 -o "$guest" "$src/app.vel"
    ;;
  llvm)
    dir=$(mktemp -d "$out/guide.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$vel" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$src/app.vel"
    exports=$(awk '/^export fn/{split($3,fn,"[(]");print "--export="fn[1]}' "$src/app.vel")
    "${WASM_LD:-wasm-ld}" --no-entry $exports --strip-all -z stack-size=1048576 "$dir"/entry.o.units/*.o -o "$guest"
    ;;
  *) echo 'usage: sh loom/guide/build.sh direct|llvm' >&2; exit 2 ;;
esac
cp -R "$src"/assets/* "$out/"
cp "$src"/*.mjs "$src"/*.css "$src"/index.html "$out/"
# The window examples on WebGPU canvases (window.html, native/web.vel), with
# the browser window host they run in.
(cd "$src/native" && "$vel" build --target loom-guide-web --backend="$backend" -O3)
cp "$src/native/.vel-cache/out/loom-guide-web" "$out/guide-window.wasm"
cp "$src/window.html" silkui/web/app-host.mjs window/browser/window-host.js window/browser/imports.js window/browser/keys.js "$out/"
echo "$guest"
mkdir -p "$out/live"
sed 's|<head>|<head><base href="../">|' "$src/index.html" >"$out/live/index.html"

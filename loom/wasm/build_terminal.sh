#!/bin/sh
set -eu
silk=$(command -v "${SILK:-silk}")
case "$silk" in /*) ;; *) silk="$PWD/$silk" ;; esac
out=$PWD/build/wasm/terminal
src=loom/wasm
vt=ghostty_vt/native
if ! test -f "$vt/build/wasm32/libghostty-vt.a"; then
  echo "Run python3 ghostty_vt/scripts/prepare --wasm-only first." >&2
  exit 1
fi
mkdir -p "$out"
dir=$(mktemp -d "$out/build.XXXXXX")
trap 'rm -rf "$dir"' EXIT
# An isolated Silk cache keeps the per-package object files of just this
# build, including modules compiled from the path dependencies.
(cd "$src" && "$silk" build --target terminal --backend=llvm --cache-dir "$dir/cache" -O3)
for f in bridge input; do
  "${ZIG:-zig}" cc -target wasm32-freestanding -O3 -ffreestanding -nostdlib -c "$vt/$f.c" -o "$dir/$f.o"
done
"${WASM_LD:-wasm-ld}" --no-entry --strip-all -z stack-size=1048576 \
 --export=terminal_open --export=terminal_close --export=terminal_heap \
 --export=terminal_scratch --export=terminal_event --export=terminal_autoscroll \
 --export=terminal_render --export=terminal_html --export=terminal_copy_len --export=terminal_copy_ptr \
 "$dir"/cache/compiler/llvm-obj/*.o "$dir/bridge.o" "$dir/input.o" \
 "$vt/build/wasm32/libghostty-vt.a" -o "$out/terminal.wasm"
cp "$src/web/terminal.html" "$out/index.html"
cp "$src/web/terminal.js" ghostty/web/terminal.css "$out/"
echo "$out/terminal.wasm"

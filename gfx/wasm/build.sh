#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${2:-direct}
case ${1:-all} in
  core|motion|showcase|smoke) targets=$1 ;;
  all) targets="core motion showcase smoke" ;;
  *) echo 'usage: sh gfx/wasm/build.sh core|motion|showcase|smoke|all [direct|llvm]' >&2; exit 2 ;;
esac
out=build/wasm/$backend
mkdir -p "$out"
# Keep the independently packaged gfx_extrude source unchanged.
root=$(mktemp -d "$out/gfx-root.XXXXXX")
trap 'rm -rf "$root"' EXIT
for package in gfx graphics fonts svg motion codec css compression; do
  ln -s "$PWD/$package" "$root/$package"
done
cp gfx/wasm/modules.vel "$root/modules.vel"
for name in $targets; do
  entry=gfx/wasm/$name.vel
  guest=gfx-$name
  case "$backend" in
    direct)
      "$vel" --root "$root" --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
        -O3 -o "$out/$guest.wasm" "$entry"
      ;;
    llvm)
      (
        dir=$(mktemp -d "$out/$guest.XXXXXX")
        trap 'rm -rf "$dir"' EXIT
        "$vel" --root "$root" --backend=llvm --target wasm32-unknown-unknown -O3 -c \
          -o "$dir/entry.o" "$entry"
        exports=$(awk '/^export fn/{split($3,fn,"[(]");print "--export="fn[1]}' "$entry")
        "${WASM_LD:-wasm-ld}" --no-entry $exports --allow-undefined-file=gfx/wasm/imports.txt \
          --strip-all -z stack-size=16777216 "$dir"/entry.o.units/*.o -o "$out/$guest.wasm"
      )
      ;;
    *) echo 'expected direct or llvm' >&2; exit 2 ;;
  esac
  echo "$out/$guest.wasm"
done
cp gfx/wasm/web/*.mjs gfx/wasm/web/*.html "$out"
cp fonts/fixtures/Amiri-Regular.subset.ttf fonts/fixtures/Amiri-LICENSE-OFL.txt "$out"

#!/bin/sh
set -eu
vel=${VEL:-vel}
backend=${2:-direct}
case ${1:-all} in
  core|motion|showcase|smoke|scene|full) targets=$1 ;;
  engine) targets="scene full" ;;
  all) targets="core motion showcase smoke" ;;
  *) echo 'usage: sh gfx/wasm/build.sh core|motion|showcase|smoke|all|engine [direct|llvm]' >&2; exit 2 ;;
esac
out=build/wasm/$backend
mkdir -p "$out"
# Keep the independently packaged gfx_extrude source unchanged.
root=$(mktemp -d "$out/gfx-root.XXXXXX")
trap 'rm -rf "$root"' EXIT
for package in binary64.vel codec compression css css_lexer css_numeric css_properties css_scan css_syntax \
  fonts gfx gfx_math graphics graphics_math image_codec jpeg motion png_codec rgba_image silkjs svg \
  vector_coverage web_encoding web_url webfonts unicode icu xml html url; do
  ln -s "$PWD/$package" "$root/$package"
done
cp gfx/wasm/modules.vel "$root/modules.vel"
echo 'pub import gfx.engine.frame { Frame, Uniforms, PacketCamera }' >"$root/frame.vel"
for name in $targets; do
  entry=gfx/wasm/$name.vel
  if [ "$name" = full ]; then
    sed 's/^pub import svg.flatten as svg$/pub import svg/' gfx/wasm/modules.vel >"$root/modules.vel"
    echo 'pub import graphics.geometry as graphics' >>"$root/modules.vel"
    # Shaped text extrusion lays out with the UI text engine.
    for package in silkui layout layout_style; do [ -e "$root/$package" ] || ln -s "$PWD/$package" "$root/$package"; done
    cat >>"$root/modules.vel" <<'EOM'
pub import fonts.directory as fontDirectory
pub import fonts.outline
pub import silkui.text as uiText
pub import silkui
pub import layout
pub import graphics.geometry as geometry
EOM
    echo 'pub import gfx.extrude.mesh { ExtrudeConfig, extrudePathToPbrMesh }' >"$root/extrude.vel"
    echo 'pub import gfx.extrude.mesh { TextSlotError, ExtrudeConfig, appendPlanarRim }' >"$root/mesh.vel"
    entry="$root/full.vel"
    "$vel" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports -O2 -o "$out/gfx-ui.wasm" ui_js/web/app.vel
    grep "^import " gfx/wasm/full.vel >"$entry"
    cat gfx/wasm/scene.vel >>"$entry"
    grep -v "^import " gfx/wasm/full.vel >>"$entry"
  fi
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

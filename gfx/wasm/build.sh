#!/bin/sh
set -eu
silk=${SILK:-silk}
backend=${2:-direct}
case ${1:-all} in
  core|motion|showcase|smoke|scene|full|studio) targets=$1 ;;
  engine) targets="scene full studio" ;;
  all) targets="core motion showcase smoke" ;;
  *) echo 'usage: sh gfx/wasm/build.sh core|motion|showcase|smoke|studio|all|engine [direct|llvm]' >&2; exit 2 ;;
esac
out=build/wasm/$backend
mkdir -p "$out"
# Keep the independently packaged gfx_extrude source unchanged.
root=$(mktemp -d "$out/gfx-root.XXXXXX")
trap 'rm -rf "$root"' EXIT
for package in binary64.silk font_types.silk codec compression css css_lexer css_numeric css_properties css_scan css_syntax \
  fonts gfx gfx_math graphics graphics_math image_codec jpeg motion png_codec rgba_image silkjs svg \
  vector_coverage web_encoding web_url webfonts unicode icu xml html url; do
  ln -s "$PWD/$package" "$root/$package"
done
cp gfx/wasm/modules.silk "$root/modules.silk"
echo 'pub import gfx.engine.frame { Frame, Uniforms, PacketCamera }' >"$root/frame.silk"
for name in $targets; do
  if [ "$name" = studio ]; then
    # The Studio frame pipeline guest builds as its own package.
    silk_abs=$(command -v "$silk")
    if [ "$backend" = llvm ]; then
      # The driver links LLVM Wasm with wasm-ld's 64 KiB default stack and does
      # not forward -Wl flags. CanvasEngine alone is larger than that, so link
      # through a wasm-ld next to clang that adds the 16 MiB stack the other
      # LLVM guests use (and the Direct linker's 1 MiB default exceeds).
      tools=$(mktemp -d "$out/studio-tools.XXXXXX")
      clang_bin=${SILK_CLANG:-$(command -v clang)}
      ln -s "$clang_bin" "$tools/clang"
      printf '#!/bin/sh\nexec %s -z stack-size=16777216 "$@"\n' \
        "${WASM_LD:-$(dirname "$clang_bin")/wasm-ld}" >"$tools/wasm-ld"
      chmod +x "$tools/wasm-ld"
      rm -f gfx/wasm/studio/studio-llvm.wasm
      (cd gfx/wasm/studio && SILK_CLANG="$PWD/../../../$tools/clang" "$silk_abs" build --no-cache --target studio-llvm)
      rm -rf "$tools"
    else
      (cd gfx/wasm/studio && "$silk_abs" build --target studio)
    fi
    cp "gfx/wasm/studio/studio-$backend.wasm" "$out/gfx-studio.wasm"
    echo "$out/gfx-studio.wasm"
    continue
  fi
  entry=gfx/wasm/$name.silk
  if [ "$name" = full ]; then
    sed 's/^pub import svg.flatten as svg$/pub import svg/' gfx/wasm/modules.silk >"$root/modules.silk"
    echo 'pub import graphics.geometry as graphics' >>"$root/modules.silk"
    # Shaped text extrusion lays out with the UI text engine.
    for package in silkui layout layout_style css_layout; do [ -e "$root/$package" ] || ln -s "$PWD/$package" "$root/$package"; done
    cat >>"$root/modules.silk" <<'EOM'
pub import fonts.directory as fontDirectory
pub import fonts.outline
pub import silkui.text as uiText
pub import silkui
pub import layout
pub import graphics.geometry as geometry
EOM
    echo 'pub import gfx.extrude.mesh { ExtrudeConfig, extrudePathToPbrMesh }' >"$root/extrude.silk"
    echo 'pub import gfx.extrude.mesh { TextSlotError, ExtrudeConfig, appendPlanarRim }' >"$root/mesh.silk"
    entry="$root/full.silk"
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports -O2 -o "$out/gfx-ui.wasm" ui_js/web/app.silk
    grep "^import " gfx/wasm/full.silk >"$entry"
    cat gfx/wasm/scene.silk >>"$entry"
    grep -v "^import " gfx/wasm/full.silk >>"$entry"
  fi
  guest=gfx-$name
  case "$backend" in
    direct)
      "$silk" --root "$root" --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
        -O3 -o "$out/$guest.wasm" "$entry"
      ;;
    llvm)
      (
        dir=$(mktemp -d "$out/$guest.XXXXXX")
        trap 'rm -rf "$dir"' EXIT
        "$silk" --root "$root" --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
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
cp gpu/browser/host.mjs "$out/webgpu-host.mjs"
cp gpu/browser/generated_schema.mjs "$out/generated_schema.mjs"
cp fonts/fixtures/Amiri-Regular.subset.ttf fonts/fixtures/Amiri-LICENSE-OFL.txt "$out"

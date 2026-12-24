#!/bin/sh
# Build the gpu_scene browser guest from the silk-modules repository root:
#   sh graphics/gpu_scene/browser/build.sh [direct|llvm]
set -eu
silk=$(command -v "${SILK:-silk}")
backend=${1:-direct}
out=build/wasm/$backend
mkdir -p "$out"
case "$backend" in
  direct)
    rm -f graphics/gpu_scene/browser/scene-direct.wasm
    (cd graphics/gpu_scene/browser && "$silk" build --target scene)
    ;;
  llvm)
    # The driver links LLVM Wasm with wasm-ld's 64 KiB default stack and does
    # not forward -Wl flags. Link through a wasm-ld next to clang that adds
    # the 16 MiB stack the other LLVM guests use, as gfx/wasm/build.sh does.
    tools=$(mktemp -d "$out/gpu-scene-tools.XXXXXX")
    trap 'rm -rf "$tools"' EXIT
    clang_bin=${SILK_CLANG:-$(command -v clang)}
    ln -s "$clang_bin" "$tools/clang"
    printf '#!/bin/sh\nexec %s -z stack-size=16777216 "$@"\n' \
      "${WASM_LD:-$(dirname "$clang_bin")/wasm-ld}" >"$tools/wasm-ld"
    chmod +x "$tools/wasm-ld"
    rm -f graphics/gpu_scene/browser/scene-llvm.wasm
    (cd graphics/gpu_scene/browser && SILK_CLANG="$PWD/../../../$tools/clang" "$silk" build --no-cache --target scene-llvm)
    ;;
  *) echo 'usage: sh graphics/gpu_scene/browser/build.sh [direct|llvm]' >&2; exit 2 ;;
esac
cp "graphics/gpu_scene/browser/scene-$backend.wasm" "$out/gpu_scene.wasm"
echo "$out/gpu_scene.wasm"

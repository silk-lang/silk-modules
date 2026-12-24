#!/bin/sh
# Native Dawn releases pinned by gpu-webgpu-sys in modules.
set -eu
cd "$(dirname "$0")/.."
d=build/gpu
archive="$d/dawn.tar.gz"
case "$(uname -sm)" in
  'Linux x86_64')
    release=ubuntu-latest
    hash=24fb115dc55b1e5acc169e3d2558eeda5f1b0d149af4a46f10602b900103cbd3
    ;;
  'Darwin arm64')
    release=macos-latest
    hash=d4f419dcbe81de4b86e6fbf172b647f41c67820a925efca55dae3bd43248d8e2
    archive="$d/dawn-$release.tar.gz"
    ;;
  'Darwin x86_64')
    release=macos-15-intel
    hash=164ac7094b8b453a704a727fcd1d77b461b1143f4f4dedb5daf04c5a53f075bd
    archive="$d/dawn-$release.tar.gz"
    ;;
  MINGW*|MSYS*) exec python gpu/prepare_windows.py ;;
  *) echo 'gpu/prepare.sh requires x86_64 Linux or arm64/x86_64 macOS. On Windows run python gpu/prepare_windows.py.' >&2; exit 1 ;;
esac
verify() {
  if [ "$release" = ubuntu-latest ]; then
    echo "$hash  $1" | sha256sum -c
  else
    echo "$hash  $1" | shasum -a 256 -c
  fi
}
mkdir -p "$d/dawn"
if [ ! -f "$archive" ]; then
  curl -fsSL --retry 3 "https://github.com/google/dawn/releases/download/v20261027.184652/Dawn-106704a9ac3fc21b1580ea85aea302ac17d416f1-$release-Release.tar.gz" -o "$archive.part"
  verify "$archive.part"
  mv "$archive.part" "$archive"
fi
verify "$archive"
tar -xzf "$archive" --strip-components=1 -C "$d/dawn"
for file in abi callbacks extensions; do
  "${CC:-cc}" -std=c11 -O2 -Wall -Wextra -Werror -fPIC -I"$d/dawn/include" -c "gpu/webgpu/sys/$file.c" -o "$d/$file.o"
done
set -- "$d/abi.o" "$d/callbacks.o" "$d/extensions.o"
if [ "$release" = ubuntu-latest ]; then
  # Bind internal Dawn calls locally, as in the upstream static link.
  output="$d/libsilk_dawn.so"
  "${CXX:-c++}" -shared -o "$output.tmp" "$@" \
    -Wl,--whole-archive "$d/dawn/lib64/libwebgpu_dawn.a" -Wl,--no-whole-archive \
    -pthread -ldl -Wl,-z,defs,-Bsymbolic-functions
else
  output="$d/libsilk_dawn.dylib"
  "${CXX:-c++}" -dynamiclib -o "$output.tmp" "$@" \
    -Wl,-force_load,"$d/dawn/lib/libwebgpu_dawn.a" \
    -framework CoreFoundation -framework Foundation -framework IOSurface \
    -framework QuartzCore -framework Cocoa -framework IOKit -framework Metal
fi
mv "$output.tmp" "$output"

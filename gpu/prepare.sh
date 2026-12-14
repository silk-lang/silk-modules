#!/bin/sh
# Native x86_64 Linux release pinned by gpu-webgpu-sys in modules.
set -eu
cd "$(dirname "$0")/.."
case "$(uname -sm)" in
  'Linux x86_64') ;;
  *) echo 'gpu/prepare.sh requires x86_64 Linux' >&2; exit 1 ;;
esac
d=build/gpu
mkdir -p "$d/dawn"
archive="$d/dawn.tar.gz"
hash=24fb115dc55b1e5acc169e3d2558eeda5f1b0d149af4a46f10602b900103cbd3
if [ ! -f "$archive" ]; then
  curl -fsSL --retry 3 'https://github.com/google/dawn/releases/download/v20261027.184652/Dawn-106704a9ac3fc21b1580ea85aea302ac17d416f1-ubuntu-latest-Release.tar.gz' -o "$archive.part"
  echo "$hash  $archive.part" | sha256sum -c
  mv "$archive.part" "$archive"
fi
echo "$hash  $archive" | sha256sum -c
tar -xzf "$archive" --strip-components=1 -C "$d/dawn"
for file in abi callbacks extensions; do
  "${CC:-cc}" -std=c11 -O2 -Wall -Wextra -Werror -fPIC -I"$d/dawn/include" -c "gpu/webgpu/sys/$file.c" -o "$d/$file.o"
done
# Bind internal Dawn calls locally, as in the upstream static link. The
# exported WebGPU entry points remain available through dlsym.
"${CXX:-c++}" -shared -o "$d/libvel_dawn.so.tmp" "$d/abi.o" "$d/callbacks.o" "$d/extensions.o" \
  -Wl,--whole-archive "$d/dawn/lib64/libwebgpu_dawn.a" -Wl,--no-whole-archive \
  -pthread -ldl -Wl,-z,defs,-Bsymbolic-functions
mv "$d/libvel_dawn.so.tmp" "$d/libvel_dawn.so"

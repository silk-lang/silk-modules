#!/bin/sh
# Cross-compiles the darwin branch of gate 24 (main.silk with the original Silk's kernels and
# checks) to arm64 and x86_64 Mach-O objects with LLVM. It stages gpu/metal as
# the `metal` module beside this package, the layout gpu/metal/check.py uses.
# Usage: gfx/metal_escape/cross.sh [silk]
set -eu
SILK=${1:-${SILK:-silk}}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
for f in "$HERE"/../../gpu/metal/*.silk; do
  b=$(basename "$f"); [ "$b" = lib.silk ] && b=metal.silk
  cp "$f" "$WORK/$b"
done
cp "$HERE/main.silk" "$HERE/lib.silk" "$WORK/"
cd "$WORK"
for arch in aarch64 x86_64; do
  "$SILK" --backend=llvm --no-cache --target "$arch-apple-darwin" -O2 -c -o "gate24-$arch.o" main.silk
  grep -q m4_muladd "gate24-$arch.o.units"/*.o
done
echo "gate 24 darwin branch compiled for arm64 and x86_64 macOS"

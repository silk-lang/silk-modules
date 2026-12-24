#!/bin/sh
# Cross-compiles the darwin branch of gate 24 (main.vel with the original Silk's kernels and
# checks) to arm64 and x86_64 Mach-O objects with LLVM. It stages gpu/metal as
# the `metal` module beside this package, the layout gpu/metal/check.py uses.
# Usage: gfx/metal_escape/cross.sh [vel]
set -eu
VEL=${1:-${VEL:-vel}}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
for f in "$HERE"/../../gpu/metal/*.vel; do
  b=$(basename "$f"); [ "$b" = lib.vel ] && b=metal.vel
  cp "$f" "$WORK/$b"
done
cp "$HERE/main.vel" "$HERE/lib.vel" "$WORK/"
cd "$WORK"
for arch in aarch64 x86_64; do
  "$VEL" --backend=llvm --no-cache --target "$arch-apple-darwin" -O2 -c -o "gate24-$arch.o" main.vel
  grep -q m4_muladd "gate24-$arch.o.units"/*.o
done
echo "gate 24 darwin branch compiled for arm64 and x86_64 macOS"

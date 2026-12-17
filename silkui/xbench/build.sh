#!/bin/sh
# Builds vel-direct and vel-loom for the xbench runner (README.md).
#   ./build.sh [path to the upstream xbench directory]
# Output: out/vel-direct and out/assets/{app.vcs,corpus.txt,picture-N.png}, out/VERSION.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
xbench=$(cd "${1:-$here/../../../modules/silk-ui/xbench}" && pwd)
cd "$here"
vel build --target vel-direct --backend=llvm -O3
vel build --target vel-loom --backend=llvm -O3
vel build --target vel-direct-sheet --backend=llvm -O3
rm -rf out
mkdir -p out/assets
# The stylesheet, compiled to VCS1 with its four @font-face fonts embedded as data: URLs.
.vel-cache/out/vel-direct-sheet "$xbench" out/assets/app.vcs
cp "$xbench/content/corpus.txt" out/assets/
cp "$xbench"/assets/images/picture-[0-3].png out/assets/
cp .vel-cache/out/vel-direct .vel-cache/out/vel-loom out/
printf '{"vel": "%s", "vel-modules": "%s", "xbench": "%s"}\n' \
  "$(basename "$(dirname "$(dirname "$(readlink -f "$(command -v vel)")")")")" \
  "$(git -C "$here" rev-parse --short=10 HEAD 2>/dev/null || echo unknown)" \
  "$(git -C "$xbench" rev-parse --short=10 HEAD 2>/dev/null || echo unknown)" > out/VERSION
echo "built $here/out/vel-direct"

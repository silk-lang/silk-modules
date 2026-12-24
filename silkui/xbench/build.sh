#!/bin/sh
# Builds silk-direct and silk-loom for the xbench runner (README.md).
#   ./build.sh [path to the upstream xbench directory]
# Output: out/silk-direct and out/assets/{app.vcs,corpus.txt,picture-N.png}, out/VERSION.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
xbench=$(cd "${1:-$here/../../../modules/silk-ui/xbench}" && pwd)
cd "$here"
silk build --target silk-direct --backend=llvm -O3
silk build --target silk-loom --backend=llvm -O3
silk build --target silk-direct-sheet --backend=llvm -O3
rm -rf out
mkdir -p out/assets
# The stylesheet, compiled to VCS1 with its four @font-face fonts embedded as data: URLs.
.silk-cache/out/silk-direct-sheet "$xbench" out/assets/app.vcs
cp "$xbench/content/corpus.txt" out/assets/
cp "$xbench"/assets/images/picture-[0-3].png out/assets/
cp .silk-cache/out/silk-direct .silk-cache/out/silk-loom out/
printf '{"silk": "%s", "silk-modules": "%s", "xbench": "%s"}\n' \
  "$(basename "$(dirname "$(dirname "$(readlink -f "$(command -v silk)")")")")" \
  "$(git -C "$here" rev-parse --short=10 HEAD 2>/dev/null || echo unknown)" \
  "$(git -C "$xbench" rev-parse --short=10 HEAD 2>/dev/null || echo unknown)" > out/VERSION
echo "built $here/out/silk-direct"

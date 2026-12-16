#!/bin/sh
# Source release and feature defines from silkjs/modules/native/nghttp2.
set -eu
cd "$(dirname "$0")/.."
archive=build/nghttp2.tar.gz
sha=e178687730c207f3a659730096df192b52d3752786c068b8e5ee7aeb8edae05a
mkdir -p build
work=$(mktemp -d "$PWD/build/nghttp2.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
if [ ! -f "$archive" ]; then
  curl -fsSL --retry 3 https://github.com/nghttp2/nghttp2/releases/download/v1.66.0/nghttp2-1.66.0.tar.gz -o "$work/archive"
  echo "$sha  $work/archive" | shasum -a 256 -c -
  mv "$work/archive" "$archive"
fi
echo "$sha  $archive" | shasum -a 256 -c -
tar -xzf "$archive" --strip-components=1 -C "$work" nghttp2-1.66.0/lib nghttp2-1.66.0/COPYING
(
  cd "$work"
  "${CC:-cc}" -O2 -fPIC -DBUILDING_NGHTTP2 -DNGHTTP2_STATICLIB -DHAVE_ARPA_INET_H=1 \
    -DHAVE_NETINET_IN_H=1 -DHAVE_CLOCK_GETTIME=1 -DHAVE_DECL_CLOCK_MONOTONIC=1 \
    -Ilib/includes -Ilib -c lib/*.c
  "${AR:-ar}" rcs libnghttp2.a ./*.o
)
mv "$work/libnghttp2.a" build/libnghttp2.a
mv "$work/COPYING" build/nghttp2-license.txt

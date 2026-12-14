#!/bin/sh
# Optional pinned libuv provider for Linux, isolated from the host install.
set -eu
cd "$(dirname "$0")"
mkdir -p ../build/napi
cd ../build/napi
archive=libuv-v1.51.0.tar.gz
if [ ! -f "$archive" ]; then
    curl -fsSL "https://dist.libuv.org/dist/v1.51.0/$archive" -o "$archive"
fi
echo "5f0557b90b1106de71951a3c3931de5e0430d78da1d9a10287ebc7a3f78ef8eb  $archive" | sha256sum -c -
tar -xzf "$archive"
cd libuv-v1.51.0
set -- src/*.c
for name in async core dl fs getaddrinfo getnameinfo loop-watcher loop pipe poll process random-devurandom \
  signal stream tcp thread tty udp proctitle linux procfs-exepath random-getrandom random-sysctl-linux; do
    set -- "$@" "src/unix/$name.c"
done
"${CC:-cc}" -std=gnu11 -D_GNU_SOURCE -D_FILE_OFFSET_BITS=64 -O2 -fno-strict-aliasing -fPIC -shared \
  -Iinclude -Isrc "$@" -lpthread -ldl -lrt -Wl,-z,defs -o ../libuv.so
cp LICENSE ../LICENSE.libuv

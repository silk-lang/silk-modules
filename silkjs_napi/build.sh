#!/bin/sh
set -eu
cd "$(dirname "$0")"
out=../build/napi
mkdir -p "$out"
cc=${CC:-cc}
if [ "$(uname -s)" = Darwin ]; then
    "$cc" -std=c11 -O2 -Wall -Wextra -Werror -Iinclude -dynamiclib native/bridge.c -o "$out/libsilknapi.dylib" -lpthread
    set -- -bundle -undefined dynamic_lookup
else
    set --
    if [ "${LIBUV:-0}" = "1" ]; then
        set -- -DUSE_LIBUV -I"$out/libuv-v1.51.0/include" -L"$out" -Wl,-rpath,'$ORIGIN' -luv
        "$cc" -std=gnu11 -O2 -Iinclude -I"$out/libuv-v1.51.0/include" -shared -fPIC fixtures/async.c -o "$out/async.node"
    fi
    "$cc" -std=c11 -O2 -Wall -Wextra -Werror -Iinclude -shared -fPIC native/bridge.c -o "$out/libsilknapi.so" "$@" -ldl -lpthread
    set -- -shared -fPIC
fi
for name in registration values lifetime threadsafe interop; do
    "$cc" -std=c11 -O2 -Iinclude "$@" "fixtures/$name.c" -lpthread -o "$out/$name.node"
done
"$cc" -std=c11 -O2 -Iinclude "$@" -DREJECT_VERSION fixtures/registration.c -o "$out/version.node"
"$cc" -std=c11 -O2 -Iinclude "$@" -DV8_ONLY fixtures/registration.c -o "$out/v8.node"

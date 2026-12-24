#!/bin/sh
# Build the engine command and the fixed-work benchmark with one toolchain.
set -eu
cd "$(dirname "$0")/.."
out=${OUT:-build/silkjs-wasm}
silk=${SILK:-silk}
zig=${ZIG:-zig}
mkdir -p "$out"
build_guest() {
    kind=$1
    name=$2
    source=$3/main.silk
    target="$out/$name-$kind"
    echo "Building $target"
    case "$kind" in
        direct)
            "$silk" --root silkjs --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports -O3 -o "$target.wasm" "$source"
            ;;
        wasi)
            objects=$(mktemp -d "$out/guest.XXXXXX")
            trap 'rm -rf "$objects"' EXIT
            "$silk" --root silkjs --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c -o "$objects/main.o" "$source"
            # The .units directory includes the entry unit as well.
            "$zig" cc -target wasm32-wasi -O3 -Wl,-z,stack-size=8388608 -Wl,--strip-all \
                silkjs_wasm/host.c "$objects"/main.o.units/*.o -o "$target.wasm"
            rm -rf "$objects"
            trap - EXIT
            ;;
        native-direct|native-llvm)
            "$silk" --root silkjs --backend="${kind#native-}" -O3 -o "$target" "$source"
            ;;
        *) echo "unknown guest kind: $kind" >&2; exit 2 ;;
    esac
}
if [ "$#" -eq 0 ]; then set -- direct wasi native-direct native-llvm; fi
for kind do
    build_guest "$kind" silkjs-wasi-bench silkjs_wasi_bench
    build_guest "$kind" silkjs-wasm silkjs_wasm
done

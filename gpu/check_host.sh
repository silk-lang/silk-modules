#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=build/gpu/host
mkdir -p "$out"
silk=${SILK:-silk}
"$silk" --backend=direct --target wasm32-unknown-unknown --root . -O3 -o "$out/direct.wasm" gpu/host_tests.silk
"$silk" --backend=llvm --no-cache --target wasm32-unknown-unknown --root . -O3 -c -o "$out/llvm.o" gpu/host_tests.silk
"${WASM_LD:-wasm-ld}" --no-entry --export=webgpu_alloc --export=webgpu_free --export=webgpu_test_used \
  --strip-all -z stack-size=1048576 "$out"/llvm.o.units/*.o -o "$out/llvm.wasm"
node gpu/host_tests.mjs "$out/direct.wasm" "$out/llvm.wasm"

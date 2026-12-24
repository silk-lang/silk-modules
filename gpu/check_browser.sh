#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=build/gpu/browser
silk=${SILK:-silk}
mkdir -p "$out"
node --test gpu/browser/host.test.mjs
for backend in direct llvm; do
  "$silk" --backend="$backend" --target wasm32-unknown-unknown --root . \
    --cfg wasmHostImports -O3 -o "$out/$backend.wasm" gpu/browser/main.silk
done
set -- "$out/direct.wasm" "$out/llvm.wasm"
node gpu/browser/lifetime.mjs "$@"
if [ "$(uname -s)" = Linux ]; then
  WEBGPU_HEADFUL=1 xvfb-run -a -s '-screen 0 640x480x24 -noreset' node gpu/browser/check.cjs "$@"
else
  node gpu/browser/check.cjs "$@"
fi

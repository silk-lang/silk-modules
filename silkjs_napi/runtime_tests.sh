#!/bin/sh
# Use a native CLI built against this checkout and the .node files from build.sh.
set -eu
cd "$(dirname "$0")"
cli=${SILKJS:-../silkjs_runtime/.vel-cache/out/silkjs-native}
out=$PWD/../build/napi
lib=libvelnapi.so
if [ "$(uname -s)" = Darwin ]; then lib=libvelnapi.dylib; fi
unset SILKJS_NAPI_PROVIDER
"$cli" -e 'if(typeof napiRequire!=="undefined")throw Error("unexpected native capability");let code;try{process.dlopen({exports:{}},"missing.node")}catch(e){code=e.code}if(code!=="ERR_DLOPEN_DISABLED")throw Error("provider should be disabled")'
export SILKJS_NAPI_PROVIDER="$out/$lib"
"$cli" fixtures/registration.cjs "$out/registration.node" "$out/version.node" "$out/v8.node"
"$cli" runtime.cjs
"$cli" bigint.cjs > "$out/limbs.vel.txt"
"$cli" --expose-gc weak.cjs > "$out/weak.vel.txt"
if command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)'; then
  node bigint.cjs > "$out/limbs.node.txt"
  node --expose-gc weak.cjs > "$out/weak.node.txt"
  cmp "$out/limbs.node.txt" "$out/limbs.vel.txt"
  cmp "$out/weak.node.txt" "$out/weak.vel.txt"
  echo "BigInt limbs, weak references and finalization matched Node"
fi
if [ "${LIBUV:-0}" = 1 ]; then
  : > "$out/cleanup.log"
  "$cli" async.mjs
  printf 'B\nasync-start\nA\nasync-end\n' | cmp - "$out/cleanup.log"
  # Shutdown must release a blocked producer even with an unreferenced queue.
  "$cli" -e 'require("../build/napi/async.node").threaded(()=>{},100000,true)'
fi
if [ -n "${SILKJS_RUNTIME_TESTS:-}" ]; then
  for case_name in values threadsafe; do
    "${NODE:-node}" "$SILKJS_RUNTIME_TESTS/napi-$case_name-smoke.cjs" "$cli"
  done
fi

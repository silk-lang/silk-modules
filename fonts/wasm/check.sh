#!/bin/sh
# Test a guest built by build.sh, from the repository root: the local suite,
# the four upstream smoke oracles and, when npm is present, the TypeScript
# typecheck in a staging copy so that node_modules stays under build/.
set -eu
out=build/wasm/${1:-direct}
node fonts/wasm/test.mjs "$out"
sh fonts/wasm/fixtures.sh
node fonts/wasm/test/smoke.ts "$out/harfrust.wasm" build/wasm/harfrust
if ! command -v npm >/dev/null 2>&1; then
  echo 'npm not found, skipping the TypeScript typecheck'
  exit 0
fi
stage=build/wasm/package
rm -rf "$stage/src" "$stage/test"
mkdir -p "$stage"
cp -R fonts/wasm/package.json fonts/wasm/package-lock.json fonts/wasm/tsconfig.json fonts/wasm/src fonts/wasm/test "$stage"
cd "$stage"
npm ci --ignore-scripts --no-audit --no-fund >/dev/null
npm run --silent typecheck
echo 'TypeScript bindings typecheck'

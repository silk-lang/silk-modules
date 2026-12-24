#!/usr/bin/env bash
# Run from the checkout root with an adjacent pinned modules checkout.
# This executes the named upstream JavaScript sources, including in Node.
set -euo pipefail

compiler=${SILK:-silk}
engine=${SILKJS_TESTS:-../modules/silkjs/modules/engine/tests}
mkdir -p build/silkjs-differential
out=build/silkjs-differential
for backend in direct llvm; do
  "$compiler" --root "$PWD/silkjs" -O3 --backend="$backend" -o "$out/$backend" silkjs/run.silk
  "$compiler" --root "$PWD/silkjs" -O3 --backend="$backend" -o "$out/$backend-module" silkjs/module_runner.silk
done
count=0
while IFS= read -r name; do
  script="$engine/silkjs/$name"
  node -e "globalThis.print=console.log;require('node:vm').runInThisContext(require('node:fs').readFileSync(process.argv[1],'utf8'))" "$script" >"$out/reference"
  for backend in direct llvm; do
    "$out/$backend" "$script" >"$out/actual"
    if ! cmp "$out/reference" "$out/actual"; then
      echo "$backend disagreed with Node on $name" >&2
      exit 1
    fi
  done
  count=$((count+1))
done < silkjs/runtime-fixtures.txt
echo "$count scripts matched Node on both backends"

# These graphs use SilkJS host behavior or experimental syntax. Check their
# own assertions on both backends and compare all output.
for backend in direct llvm; do
  module="$out/$backend-module"
  {
    "$module" "$engine"/silkjs/module_using_export{.js,_fixture.mjs}
    "$module" "$engine"/silkjs/source_phase_{imports.js,default_fixture.mjs,static_fixture.mjs}
    "$module" "$engine"/upstream/{test_cyclic_import,fixture_cyclic_import,assert}.js
    "$module" "$engine"/silkjs/code_cache/{lib,dep}.mjs
  } > "$out/$backend.log"
done
cmp "$out/direct.log" "$out/llvm.log"
echo "4 module graphs completed on both backends"

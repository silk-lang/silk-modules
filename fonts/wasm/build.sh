#!/bin/sh
# Build the two standalone WebAssembly guests from the repository root.
set -eu
silk=${SILK:-silk}
backend=${2:-direct}
case ${1:-} in
  fonts) guest=harfrust; exports='--export=hr_shape --export=hr_font_info' ;;
  svg) guest=svg; exports='--export=svg_render --export=svg_render_at' ;;
  *) echo 'usage: sh fonts/wasm/build.sh fonts|svg [direct|llvm]' >&2; exit 2 ;;
esac
out=build/wasm/$backend
mkdir -p "$out"
entry="$1/wasm/main.silk"
case "$backend" in
  direct)
    "$silk" --root . --backend=direct --target wasm32-unknown-unknown --cfg wasmHostImports \
      -O3 -o "$out/$guest.wasm" "$entry"
    ;;
  llvm)
    # Link only units emitted by this build, excluding stale cache objects.
    dir=$(mktemp -d "$out/$guest.XXXXXX")
    trap 'rm -rf "$dir"' EXIT
    "$silk" --root . --backend=llvm --no-cache --target wasm32-unknown-unknown -O3 -c \
      -o "$dir/entry.o" "$entry"
    "${WASM_LD:-wasm-ld}" --no-entry $exports --allow-undefined-file=fonts/wasm/imports.txt \
      --strip-all -z stack-size=16777216 "$dir"/entry.o.units/*.o -o "$out/$guest.wasm"
    ;;
  *) echo 'expected direct or llvm' >&2; exit 2 ;;
esac
cp fonts/wasm/src/runtime.mjs "$out"
if [ "$guest" = harfrust ]; then
  node --input-type=module -e '
    import { readFileSync, writeFileSync } from "node:fs"
    import { stripTypeScriptTypes } from "node:module"
    writeFileSync(process.argv[1], stripTypeScriptTypes(readFileSync("fonts/wasm/src/harfrust.ts", "utf8")))
  ' "$out/harfrust.mjs"
  # The npm package serves the most recent build as harfrust-wasm/harfrust.wasm.
  mkdir -p fonts/wasm/dist
  cp "$out/$guest.wasm" fonts/wasm/dist/harfrust.wasm
else
  sed 's@../../fonts/wasm/runtime.mjs@./runtime.mjs@' svg/wasm/svg.mjs >"$out/svg.mjs"
fi
echo "$out/$guest.wasm"

#!/bin/sh
# Bundles the Temporal prelude into ../prelude/temporal.js and regenerates
# ../prelude_temporal.silk. Needs Node and network access for esbuild.
# Set ESBUILD to a local esbuild binary to skip npx.
set -e
cd "$(dirname "$0")"
# A fixed staging directory keeps the bundle's path comments stable.
work=.bundle
rm -rf "$work"
trap 'rm -rf "$work"' EXIT
python3 prepare.py polyfill "$work/polyfill"
cp -r shims native.mjs engine_intl.mjs "$work/"
${ESBUILD:-npx --yes esbuild@0.24.2} "$work/polyfill/shim.mjs" --bundle --format=iife --target=es2022 \
  --keep-names --legal-comments=none --log-level=warning --outfile=../prelude/temporal.js
python3 ../generate_prelude.py

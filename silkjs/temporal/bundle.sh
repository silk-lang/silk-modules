#!/bin/sh
# Bundles the Temporal prelude into ../prelude/temporal.js and regenerates
# ../prelude_temporal.vel. Needs Node and network access for esbuild.
set -e
cd "$(dirname "$0")"
npx --yes esbuild@0.24.2 polyfill/shim.mjs --bundle --format=iife --target=es2022 \
  --keep-names --legal-comments=none --log-level=warning --outfile=../prelude/temporal.js
python3 ../generate_prelude.py

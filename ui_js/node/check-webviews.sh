#!/bin/sh
# Run in ui_js/node after preparing the pinned workspace as in ../packages/.
set -eu
js=${1:-../../build/ui-packages/f87d6157f4d38a09894a14c2003acfd984765eb7/js}
app=$js/examples/webview-check/app.js
test -f "$app" || { echo "First run silk task ui-packages ../modules prepare from the root" >&2; exit 1; }
for b in direct llvm; do
  "${SILK:-silk}" build --target node --backend="$b" --cfg allocChecks -O3
  out=.silk-cache/out/node
  "$out" fixtures/webviews.mjs
  "$out" "$app" --npm-core --chromium-webviews
  "$out" "$app" --chromium-webviews
done

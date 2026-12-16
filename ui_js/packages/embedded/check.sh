#!/bin/sh
set -eu
cd "$(dirname "$0")"
revision=f87d6157f4d38a09894a14c2003acfd984765eb7
examples=../../../build/ui-packages/$revision/js/examples
for name in react-counter foldkit-counter browser-globals prosemirror-editor effect-ui-showcase; do
  if ! test -s "$examples/$name/dist/app.js"; then
    echo "Missing $name. Build the examples with vel task ui-packages ../modules first." >&2
    exit 1
  fi
done
backend=${1:-direct}
"${VEL:-vel}" build --backend="$backend" -O3 --cfg allocChecks --no-cache
for name in react-counter foldkit-counter browser-globals prosemirror-editor effect-ui-showcase; do
  .vel-cache/out/ui_js_bundles "$name" "$examples/$name/dist/app.js"
  echo "$name ($backend) passed"
done

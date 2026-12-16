#!/bin/sh
# Run the npm example apps and the host fixtures on the SilkJS runtime in
# place of Node, as upstream ui-js-node does. Build silkjs-native first
# (silkjs_runtime/README.md) and the examples with `vel task ui-packages`.
#   sh ui_js/node/silkjs-check.sh /abs/path/silkjs-native [direct|llvm]
set -eu
runtime=${1:?usage: silkjs-check.sh /abs/path/silkjs-native [direct|llvm]}
backend=${2:-direct}
cd "$(dirname "$0")"
revision=f87d6157f4d38a09894a14c2003acfd984765eb7
work=../../build/ui-packages/$revision
examples=$work/js/examples
"${VEL:-vel}" build --target node --backend="$backend" -O3 --cfg allocChecks
host=.vel-cache/out/node
export SILK_UI_JS_RUNTIME="$runtime"
scripts=$(mktemp -d)
trap 'rm -rf "$scripts"' EXIT

app() {
  name=$1
  shift
  printf '%s\n' "$@" > "$scripts/$name.script"
  "$host" "$examples/$name/dist/app.js" --headless "$scripts/$name.script"
  echo "$name ($backend, SilkJS) passed"
}
app plain-counter 'wait --text "Clicked 0 times"' 'click --test-id counter' 'wait --text "Clicked 1 time"'
app react-counter 'wait --text "CLICK ANYWHERE"' 'click --test-id counter' 'wait --text CLICKED'
app foldkit-counter 'wait --text "CLICK ANYWHERE"' 'click --test-id counter' 'wait --text CLICKED'
app browser-globals 'wait --text "body is an element"' 'wait --text "keys 0"'
app text-showcase 'wait --text "of Words"'
app effect-ui-showcase 'wait --text Signal'
app prosemirror-editor 'wait --text "Hello world"' 'wait --text "Second paragraph"'
if test -f "$examples/react-counter/dist-silk/app.js"; then
  "$host" "$examples/react-counter/dist-silk/app.js" --headless fixtures/headless.script
  echo "react-counter with a SILKCSS sheet ($backend, SilkJS) passed"
fi
for fixture in fixtures/stylesheet.mjs fixtures/canvas.mjs fixtures/webviews.mjs; do
  "$host" "$fixture"
  echo "$fixture ($backend, SilkJS) passed"
done
"$host" ../canvas/demo.js --headless ../canvas/headless.script
echo "canvas demo ($backend, SilkJS) passed"
# Not yet on SilkJS: fixtures/adoption.mjs (microtask order after a
# top-level await), fixtures/net.js (crypto.randomUUID), the dev server
# (AsyncFunction constructor) and --image (V8 code caches).

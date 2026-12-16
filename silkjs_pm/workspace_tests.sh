#!/usr/bin/env bash
# Workspace globs, bins, filters and command arguments, entirely offline.
set -eu
exe=$(realpath "${1:?expected path to silkjs}")
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export HOME="$root" SILKJS_STORE="$root/store"
cd "$root"
mkdir -p packages/{app,lib,skipped,empty,.internal} tools/a/b/deep elsewhere tools/node_modules/deep
cat >package.json <<'JSON'
{"name":"repo","workspaces":{"packages":["!packages/skipped","./{packages,plugins}/*/","tools/**/d[e-f]ep"]}}
JSON
for dir in packages/skipped packages/.internal elsewhere tools/node_modules/deep; do
  echo '{"name":"excluded","dependencies":{"missing":"workspace:*"}}' >"$dir/package.json"
done
ln -s ../elsewhere packages/linked
echo '{"name":"deep"}' >tools/a/b/deep/package.json
echo '{"name":"@repo/lib","version":"1.0.0","bin":{"lib":"cli.js"}}' >packages/lib/package.json
echo '#!/bin/sh' >packages/lib/cli.js
echo '{"name":"app","dependencies":{"@repo/lib":"workspace:^","uno":"workspace:@repo/lib@^1"}}' >packages/app/package.json
"$exe" install --offline --filter app
test packages/app/node_modules/@repo/lib -ef packages/lib
test packages/app/node_modules/uno -ef packages/lib
test packages/app/node_modules/.bin/lib -ef packages/lib/cli.js
test ! -e packages/lib/node_modules
test ! -e tools/a/b/deep/node_modules
if "$exe" install --offline -F excluded; then exit 1; fi
python3 - <<'PY'
import json
assert list(json.load(open("sjs.lock"))["importers"]) == [".","packages/app","packages/lib","tools/a/b/deep"]
PY
(cd packages/app && "$exe" ci --offline --filter app...)
test -d packages/lib/node_modules
test ! -e packages/app/sjs.lock
(cd packages/skipped && "$exe" run --if-present none)
echo '{"name":"app","dependencies":{"@repo/lib":"workspace:^2"}}' >packages/app/package.json
if "$exe" install --offline; then exit 1; fi
mkdir "$root/commands"
cd "$root/commands"
cat >package.json <<'JSON'
{"name":"app","version":"2.0.0","scripts":{"prebuild":"printf 'pre ' > log","build":"printf '%s|' \"$npm_lifecycle_event $npm_package_name@$npm_package_version\" >> log; printf '%s|' >> log","postbuild":"printf ' post' >> log","prefail":"exit 7","fail":"printf never > never","tool":"tool from-a-script"}}
JSON
"$exe" run >list
test "$(head -1 list)" = "prebuild: printf 'pre ' > log"
"$exe" run build "two words" "it's \$HOME"
test "$(cat log)" = "pre build app@2.0.0|two words|it's \$HOME| post"
if "$exe" run fail; then exit 1; else test "$?" = 7; fi
test ! -e never
if "$exe" run nothing; then exit 1; fi
mkdir -p node_modules/.bin
cat >node_modules/.bin/tool <<'SH'
#!/bin/sh
printf '%s,' "$@" >> "$INIT_CWD/tool.log"
exit 3
SH
chmod +x node_modules/.bin/tool
if "$exe" run tool; then exit 1; else test "$?" = 3; fi
if "$exe" exec tool "a b" --flag; then exit 1; else test "$?" = 3; fi
test "$(cat tool.log)" = 'from-a-script,a b,--flag,'

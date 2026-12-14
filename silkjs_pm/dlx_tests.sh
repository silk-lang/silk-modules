#!/usr/bin/env bash
# Run only locally generated packages from a temporary offline store.
set -eu
exe=$(realpath "${1:?expected path to silkjs}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME=$work SILKJS_STORE=$work/store
mkdir -p "$SILKJS_STORE" "$work/origin"
cd "$work/origin"
python3 - <<'PY'
import hashlib, io, json, os, pathlib, tarfile
store = pathlib.Path(os.environ['SILKJS_STORE'])
for name, bins in [('@scope/dep', {}), ('demo', {'other':'other', 'demo':'chosen'}),
                   ('single', {'cmd':'chosen'}), ('multiple', {'x':'chosen','y':'other'})]:
    buf = io.BytesIO()
    package = dict(name=name, version='1.0.0', bin=bins)
    files = {'package.json': json.dumps(package), 'other':'#!/bin/sh\nexit 4\n',
             'chosen':'#!/bin/sh\nprintf "%s|%s|%s" "$PWD" "$1" "$2"\n'}
    with tarfile.open(fileobj=buf,mode='w:gz') as archive:
        for path, value in files.items():
            entry = tarfile.TarInfo('package/'+path)
            entry.size = len(value.encode())
            archive.addfile(entry,io.BytesIO(value.encode()))
    digest = hashlib.sha1(buf.getvalue()).hexdigest()
    (store/('tgz-'+digest)).write_bytes(buf.getvalue())
    package['dist'] = {'tarball':'https://fixture.invalid/unused.tgz', 'shasum':digest}
    doc = {'name':name, 'dist-tags':{'latest':'1.0.0'}, 'versions':{'1.0.0':package}}
    key = hashlib.sha256(('https://registry.npmjs.org/'+name.replace('/','%2f')).encode()).hexdigest()
    (store/('doc-'+key)).write_text('\n'+json.dumps(doc))
PY
if "$exe" dlx --offline @scope/dep@1.0.0 2>error; then exit 1; fi
grep -F '@scope/dep@1.0.0' error
test -f "$SILKJS_STORE/dlx/@scope+dep@1.0.0/node_modules/@scope/dep/package.json"
if "$exe" dlx --offline nothing-by-this-name 2>error; then exit 1; fi
test ! -e "$SILKJS_STORE/dlx/nothing-by-this-name@latest"
if "$exe" dlx --offline multiple 2>error; then exit 1; fi
test "$("$exe" dlx --offline demo@1.0.0 'a b' --silent)" = "$PWD|a b|--silent"
test "$("$exe" dlx --offline single arg)" = "$PWD|arg|"
test ! -e node_modules
# A fixed release keeps its resolution even after metadata eviction.
mkdir ../docs
mv "$SILKJS_STORE"/doc-* ../docs/
test "$("$exe" dlx --offline demo@1.0.0 'new' --flag)" = "$PWD|new|--flag"
test ! -e package.json

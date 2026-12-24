#!/bin/sh
# Use a trusted adjacent checkout of silk-lang/modules at f87d615.
set -eu
cd "$(dirname "$0")"
source_dir=$(cd "../../modules/silkjs/modules" && pwd)
benchmark="$source_dir/engine/bench/react"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
compiler=${SILK:-silk}
silk=${ORIGINAL_SILK:-$HOME/.silk-original/bin/silk}
original=${ORIGINAL_DRIVER:-}
if [ -z "$original" ]; then
  cp -R "$source_dir/engine" "$source_dir/benchkit" "$work/"
  driver="$work/engine/bench/react/driver"
  (cd "$driver" && "$silk" build --release --ignore-silk-version)
  original=$(find "$driver/build" -path '*/release/silkjs-react-bench' -type f -print -quit)
  test -x "$original"
fi
for backend in direct llvm; do
  "$compiler" build --no-cache -O3 --backend="$backend"
  cp .silk-cache/out/silkjs-react-bench "$work/$backend"
  python3 tests.py "$benchmark/dist/bundle.js" --driver "$work/$backend" --full
done
python3 compare.py "$benchmark/dist/bundle.js" "$original" "$work/direct" "$work/llvm" "$@"

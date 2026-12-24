#!/bin/sh
# Compare CPU consumed by the recording thread. Reuse the original Silk release
# object, and link both implementations against the same Dawn shared library.
set -eu
cd "$(dirname "$0")"
case "$(uname -sm)" in
  'Linux x86_64') ;;
  *) echo "This comparison requires Linux x86-64." >&2; exit 2 ;;
esac
: "${ORIGINAL_BENCH_OBJECT:?Set ORIGINAL_BENCH_OBJECT to the absolute path of the compiled original Silk benchmark object}"
src=${WEBGPU_SOURCE:-../../../modules/lib/native/modules/gpu/webgpu}
gpu="$PWD/../../build/gpu"
work=$(mktemp -d "$gpu/recording.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
# The upstream support file takes the only clock measurements in the original Silk
# benchmark. Keep the driver, process timers and frame protocol untouched.
grep -q 'clock_gettime(CLOCK_MONOTONIC,' "$src/bench/support.c"
sed 's/clock_gettime(CLOCK_MONOTONIC,/clock_gettime(CLOCK_THREAD_CPUTIME_ID,/' "$src/bench/support.c" >"$work/support.c"
"${CC:-cc}" -std=c11 -O3 -I"$gpu/dawn/include" -I"$src/bench" -c "$work/support.c" -o "$work/support.o"
"${CC:-cc}" -std=c11 -O3 -I"$gpu/dawn/include" -c "$src/sys/native/callbacks.c" -o "$work/callbacks.o"
"${CXX:-c++}" -no-pie "$ORIGINAL_BENCH_OBJECT" "$work/support.o" "$work/callbacks.o" "$gpu/libsilk_dawn.so" \
  -pthread -ldl -lm -o "$work/original"
"${SILK:-silk}" build --backend="${BACKEND:-llvm}" -O3 --cfg threadCpu --cache-dir "$work/cache"
python3 compare.py --original "$work/original" --silk "$work/cache/out/webgpu_bench" "$@"

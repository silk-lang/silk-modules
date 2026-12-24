# Native WebGPU CPU benchmark

This package implements [the upstream protocol](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/native/modules/gpu/webgpu/bench/protocol.json) with the Silk WebGPU wrapper. Build the [pinned Dawn shared library](../README.md) first. Use the same Vulkan driver for both executables. For Chromium SwiftShader on Linux, export `VK_DRIVER_FILES=/usr/lib/chromium/vk_swiftshader_icd.json`.

```sh
cd gpu/bench
BENCH_CASE=0 BENCH_N=10000 BENCH_FRAMES=10 silk run --backend=llvm -O3
```

| BENCH_CASE | Name | Work per frame |
| --- | --- | --- |
| 0 | draws | N six-vertex draws, alternating the first instance over 64 tiles |
| 1 | writes | N queue writes of 16 bytes at offset zero, then an empty submission |
| 2 | binds | N draws alternating between two distinct equivalent bind groups |
| 3 | rects10k | One draw of 10,000 rounded rectangles |
| 4 | rects100k | One draw of 100,000 rounded rectangles |

The default case is 0. N defaults to 10,000 and accepts 64–1,000,000. Measured frame count defaults to 10 and accepts 1–10,000. Two extra frames warm up the driver. CPU time is the sum of monotonic elapsed nanoseconds for encoding, queue writes, submission and temporary object release. Device setup, queue drains, event processing, uncaptured-error checks, readback and hashing are outside the timed interval. Each frame finishes on the GPU before the next starts. Software Vulkan may therefore take much longer than the reported CPU interval.

The final readback checks each byte of a 64×64 RGBA8 target against the independent rounded-rectangle distance formula, tolerating one unit of UNORM rounding. The writes test checks all 16 bytes exactly. The canonical FNV-1a checksum is 15506621279517942565 for rendering and 16712008635831575701 for writes. Only successful checks emit JSON. Callgrind markers are not implemented.

## Compare with the original Silk

The following example assumes a sibling checkout of modules and its pinned original Silk compiler, with Clang available. Run from `gpu/bench`.

```sh
(cd ../../../modules/lib/native/modules/gpu/webgpu/bench && $ORIGINAL_SILK build --release --backend llvm)
silk build --backend=llvm -O3
python3 compare.py \
  --original ../../../modules/build/x86_64-unknown-linux-gnu/release/gpu-webgpu-bench \
  --frames 10 --repeats 3 > ../../build/gpu/comparison.jsonl
```

[compare.py](compare.py) alternates which implementation runs first. It checks the workload identity, frame and operation counts and canonical checksum on every invocation, saves the original measurements on stdout, and prints median nanoseconds per frame, the observed range and the Silk/original ratio on stderr. A ratio above 1 means Silk took longer. Use `--silk` to override the default binary path and `--cases draws writes binds` to select workloads. Use a quiet host, especially for software Vulkan. The measurements do not separate driver, scheduling and wrapper costs.

## Short repeat for software Vulkan

On Debian 13 x86-64 with libLLVM 19, the optional [lavapipe setup](lavapipe.sh) extracts the pinned Mesa 25.0.7 driver under `build/gpu/` and prints its ICD path. The script checks the package hash and loads the library once to check its runtime dependencies. It leaves the host driver configuration unchanged.

From the repository root with the original Silk release binary built as above, run the following. Both children inherit the same software adapter and worker count.

```sh
sh gpu/prepare.sh
(cd gpu/bench && silk build --backend=llvm -O3)
export VK_DRIVER_FILES="$(sh gpu/bench/lavapipe.sh)"
export LP_NUM_THREADS=2
python3 gpu/bench/compare.py \
  --original ../modules/build/x86_64-unknown-linux-gnu/release/gpu-webgpu-bench \
  --frames 5 --repeats 3 --cases rects100k > build/gpu/rects100k.jsonl
```

Omit `--cases rects100k` for all five workloads. With prebuilt binaries the full 30-run comparison took about 51 seconds on a busy four-CPU VM. Driver choice matters. SwiftShader took several seconds just to drain one 100,000-instance frame. A quiet repeat should leave enough time for each driver to finish.

## What the timer measures

The 100,000-instance and 10,000-instance cases each record one draw. Both implementations finish the encoder, release it, submit the command buffer and release it before stopping the timer. They then wait on one queue completion future, process events and consume errors. A callback records uncaptured errors independently of the blocking queue wait. The error check does not push a validation scope around each frame or start a second wait. The reported CPU number includes elapsed time while descheduled during encoding or submission. It excludes queue drain time, so it cannot establish end-to-end rendering speed.

To isolate static versus shared linking, compile the unchanged upstream C reference twice from the repository root. Link both against the same headers and object files, then use the same environment variables and compare checksums and `cpu_ns` across alternating runs.

```sh
d=build/gpu
src=../modules/lib/native/modules/gpu/webgpu/bench
for unit in main support; do
  cc -std=c11 -O3 -I"$d/dawn/include" -c "$src/$unit.c" -o "$d/bench-$unit.o"
done
c++ "$d/bench-main.o" "$d/bench-support.o" "$d/dawn/lib64/libwebgpu_dawn.a" \
  -pthread -ldl -lm -o "$d/c-static"
c++ "$d/bench-main.o" "$d/bench-support.o" "$PWD/$d/libsilk_dawn.so" \
  -pthread -ldl -lm -o "$d/c-shared"
export BENCH_CASE=4 BENCH_FRAMES=5
for mode in static shared shared static; do
  echo "$mode"
  "$d/c-$mode"
done
```

## Compute command recording

[The compute driver](compute/main.silk) checks the staging buffer after each batch of 256 single-workgroup increments. It prints the pass mode (0 for one pass per dispatch and 1 for a shared pass) and elapsed recording time in nanoseconds. Submission, readback and wait time are excluded. From `gpu/bench/compute`, run `silk run --backend=direct -O3` and repeat with LLVM.

Linux SwiftShader and compiler `28a5f68`, two warmup pairs and 15 alternating measured pairs gave median recording times of 231.4 → 76.7 µs on Direct and 279.1 → 83.5 µs on LLVM. Median within-pair elapsed time fell by 66.6% and 67.0%. These measurements cover CPU command construction. GPU execution depends on the adapter and workload.

## Recording thread CPU time on Linux

The main comparison uses elapsed monotonic time. On a shared machine,
descheduling during queue submission can dominate the interval. Use
[thread_compare.sh](thread_compare.sh) for an additional comparison that
measures CPU time consumed by the recording thread. The script reuses the
the original Silk benchmark's compiled object. It recompiles only its C support and
callback bridge, substitutes `CLOCK_THREAD_CPUTIME_ID` in the support timer
and links against the same Dawn shared library used by Silk. It builds the
Silk benchmark with `--cfg threadCpu` to select the same clock. Other driver
threads and GPU work are excluded. Results from the two clocks are separate
measurements.

On Linux x86-64, build the release original Silk benchmark and Dawn library as
described above. Set `ORIGINAL_BENCH_OBJECT` to the absolute path of the original Silk
object that defines `main` and references `bench_begin`. The original Silk build's
`gpu-webgpu-bench.units/link` lists the object paths. The following
example runs from the Silk modules repository root.

```sh
export VK_DRIVER_FILES="$(sh gpu/bench/lavapipe.sh)"
export LP_NUM_THREADS=2
export ORIGINAL_BENCH_OBJECT=/absolute/path/to/compiled-benchmark.o
sh gpu/bench/thread_compare.sh --frames 5 --repeats 3 >build/gpu/thread.jsonl
```

Set `BACKEND=direct` for the Direct backend. Use the same options accepted
by `compare.py`, including `--cases`, `--count`, `--frames` and
`--repeats`. The timing variant uses a private temporary cache and leaves
your normal benchmark executable unchanged.

# Engine benchmarks

Build the [Dawn library](../../../gpu/README.md) first. Use the same Silk compiler as the example. From this directory run the following commands on Linux.

```sh
python3 build-reference.py
silk build --backend=llvm -O3 -flto
taskset -c 2 python3 compare.py
SILK_GFX_ROWS=1 taskset -c 2 python3 compare.py
SILK_GFX_TRANSPORT=1 .silk-cache/out/gfx_engine_bench
```

Set `SILK` to the original Silk launcher path if needed. The reference builder defaults to an adjacent modules checkout and accepts an alternate checkout path. It copies upstream `raycast.silk` and `math.silk` into a temporary project and imports upstream gfx-math. It supplies the geometry enum and camera matrix declaration required by that source. This isolates the CPU picking loop from renderer dependencies.

## Picking

Both picking programs intersect 4,194,304 rays against a sphere stretched by 2 along X. They check the hit distance and world point against the front plane and require 2,101,248 hits. The runner alternates launch order for eight repetitions. Times include process startup and exclude renderer work. Choose a CPU available to your process in place of CPU 2 if necessary.

Use `-flto` for repeated single queries across package boundaries. Without link-time optimization, LLVM compiles the loop separately from the geometry function. Each iteration calls into the engine and recomputes the inverse scales. The engine now requests inlining for `raycastGeometry` and `geometryDistance`. With `-O3 -flto` LLVM can see which model and primitive remain fixed, remove redundant transforms and combine independent queries. The tested x86-64 build emitted two four-lane `sqrtps` instructions per loop iteration. A varying model or a different compiler may produce different machine code.

To isolate this effect, build again with `silk build --backend=llvm -O3` and repeat the single-query command. Earlier, before the inlining change, an LLVM `-O3` run on this shared Linux VM took 62.42 ms of user CPU for Silk and 21.14 ms for the original Silk. Recheck both configurations on a quiet machine before drawing throughput conclusions.

`SILK_GFX_ROWS=1` runs an additional Silk workload. It transforms the origin, spacing and direction once per row of 1,024 parallel rays and writes a compact array of hits. The original Silk reference continues to use individual queries. Compare these separately because the row API includes the cost of materializing the array.

The row routine clips long rows against the fastest-changing projected
coordinate of the sphere. The search uses the same floating-point
expression as the point test to retain tangent hits. It skips work on
both sides of the interval and still writes every hit in order.

An eight-run Linux sample with Silk eb70b51 at LLVM `-O3 -flto` on CPU 2
gave the following medians. CPU time is user time. The shared VM was
under load, so elapsed times varied substantially.

| Query | Original Silk elapsed | Silk elapsed | Original Silk CPU | Silk CPU |
|---|---:|---:|---:|---:|
| Individual rays | 44.39 ms | 17.43 ms | 21.18 ms | 9.03 ms |
| Silk row API vs individual original Silk rays | 47.34 ms | 40.16 ms | 21.62 ms | 19.05 ms |

The earlier Silk row implementation used 22.56 ms of CPU vs 20.02 ms for
the original Silk in a different run. These figures apply only to the constant-model
fixture and the specified compiler flags.

## WebGPU transport

The separate WebGPU transport test alternates six pairs of 24-frame batches after three warmup frames. Both paths render the same upstream fixture at 257 by 257 and wait for device completion. The CPU path reads back every frame. The shared path submits texture views and reads back the last frame outside the timed interval. The test validates matching final image checksums. On SwiftShader here the medians were 755 ms per CPU batch and 671 ms per shared batch, with substantial run-to-run variation. This compares two Silk presentation paths. It does not compare the original Silk renderer.

## Clustered lights

Run `SILK_GFX_CLUSTERS=1 .silk-cache/out/gfx_engine_bench` after building.
This mode compares the full 24-light loop with the 8 by 4 by 8 cluster
masks on a lit box at 257 by 257. It alternates six pairs of 24 frames,
waits for WebGPU completion and verifies identical final image checksums.
The cost of constructing and uploading masks is included. Lights here
have short ranges. A scene where every light reaches every tile has less
opportunity to skip fragment work.

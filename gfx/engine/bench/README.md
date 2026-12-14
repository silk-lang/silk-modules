# Engine benchmarks

Build the [Dawn library](../../../gpu/README.md) first. Use the same Vel compiler as the example. From this directory run the following commands on Linux.

```sh
python3 build-reference.py
vel build --backend=llvm -O3
taskset -c 2 python3 compare.py
VEL_GFX_ROWS=1 taskset -c 2 python3 compare.py
VEL_GFX_TRANSPORT=1 .vel-cache/out/gfx_engine_bench
```

Set `SILK` to the Silk launcher path if needed. The reference builder defaults to an adjacent modules checkout and accepts an alternate checkout path. It copies upstream `raycast.silk` and `math.silk` into a temporary project and imports upstream gfx-math. It supplies the geometry enum and camera matrix declaration required by that source. This isolates the CPU picking loop from renderer dependencies.

Both picking programs intersect 4,194,304 rays against a sphere stretched by 2 along X. They check the hit distance and world point against the front plane and require 2,101,248 hits. The runner alternates launch order for eight repetitions. An initial run during development measured 233.9 ms of user CPU for Vel and 28.7 ms for Silk. Passing rays and transforms by reference and using the hardware square root reduced the cost. The following separate run used Vel a2ac953 with LLVM at `-O3` on logical CPU 2 in a shared Linux VM.

| Vel API | Silk median CPU | Vel median CPU | Silk elapsed | Vel elapsed |
|---|---:|---:|---:|---:|
| Single query | 21.14 ms | 62.42 ms | 22.15 ms | 62.78 ms |
| Row of 1,024 parallel rays | 20.08 ms | 22.94 ms | 20.32 ms | 23.31 ms |

**Both Vel paths were slower.** The row API transforms the origin, spacing and direction once per row. It is an additional workload that reuses a fixed model, with the original Silk single-query loop as a reference. The two measurements use separately timed Silk runs. The benchmark includes process startup and excludes renderer work. Other workloads may distribute calls across many transforms.

The separate WebGPU transport test alternates six pairs of 24-frame batches after three warmup frames. Both paths render the same upstream fixture at 257 by 257 and wait for device completion. The CPU path reads back every frame. The shared path submits texture views and reads back the last frame outside the timed interval. The test validates matching final image checksums. On SwiftShader here the medians were 755 ms per CPU batch and 671 ms per shared batch, with substantial run-to-run variation. This compares two Vel presentation paths. It does not compare the Silk renderer.

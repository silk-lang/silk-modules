# Studio frame benchmark

This benchmark compares CanvasEngine's studio profile with the original Silk's `Engine.render` from `lib/gfx/modules/gfx`. Both render the same frame 240 times at 320 by 200. The scene has 64 spheres and boxes with metal, clearcoat and sheen materials on a ground plane, a shadowed sun and 24 clustered point lights. GTAO, bloom, SMAA and AgX are enabled. The camera orbits the scene. Both programs submit each frame without reading it back, then read back the last one.

Build the [Dawn library](../../../../gpu/README.md) and install the original Silk release named in the modules checkout. Then run these commands from this directory on Linux:

```sh
python3 build-reference.py ../../../../../modules
vel build --backend=llvm -O3
VK_DRIVER_FILES=/opt/lavapipe/lvp_icd.json python3 compare.py
```

`build-reference.py` takes the path of an unmodified modules checkout. Set `SILK` to the original Silk launcher if it is not on `PATH`. `compare.py` alternates launch order for `GFX_BENCH_RUNS` repetitions (default 6) and prints medians. It fails if more than 1.5% of the final pixels differ by more than 4 in a channel.

In `gfx/src/material.silk`, `GeometryKind.Plane.toU32()` returns 5, which selects the cone slice of the primitive mesh. The slices are ordered sphere, box, plane, torus, cylinder and cone, and the engine bindings map Plane to 2. The reference therefore draws the ground with `GeometryKind.Torus`, whose code 2 selects the plane slice.

## Results

Vel release 690, LLVM `-O3`, Mesa lavapipe on a shared 4-core Linux VM. CPU is process CPU time. Lavapipe rasterizes on its own threads, so it includes the GPU work. Recording is the CPU time of the thread that encodes and submits.

| Median of 8, ms | Original Silk | Vel |
|---|---:|---:|
| Wall, 240 frames | 5050.66 | 4743.67 |
| Process CPU | 12721.60 | 12646.14 |
| Recording thread CPU | 21.86 | 17.39 |

In the final frame, 127 of 64,000 pixels differ, by at most 12 in a channel. Process CPU time is equal and Vel records each frame with about 20% less CPU. Other builds started during this run and the load average rose from 1.4 to 5.6, so the wall times are noisy. A six-run sample just before it gave 8171 ms for the original Silk and 5671 ms for Vel. An earlier run with release 687 at load 2 to 4 gave Vel 8.6% more wall time with equal CPU time. Across these runs the wall difference changes sign while CPU time stays equal, so it comes from load rather than from the engine.

If `silk` reports that its version is not installed although `$ORIGINAL_SILK use` ran before, set `SILK_HOME` to the directory that holds its toolchains.

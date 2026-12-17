# Studio frame benchmark

This benchmark compares CanvasEngine's studio profile with Silk's `Engine.render` from `lib/gfx/modules/gfx`. Both render the same frame 240 times at 320 by 200. The scene has 64 spheres and boxes with metal, clearcoat and sheen materials on a ground plane, a shadowed sun and 24 clustered point lights. GTAO, bloom, SMAA and AgX are enabled. The camera orbits the scene. Both programs submit each frame without reading it back, then read back the last one.

Build the [Dawn library](../../../../gpu/README.md) and install the Silk release named in the modules checkout. Then run these commands from this directory on Linux:

```sh
python3 build-reference.py ../../../../../modules
vel build --backend=llvm -O3
VK_DRIVER_FILES=/opt/lavapipe/lvp_icd.json python3 compare.py
```

`build-reference.py` takes the path of an unmodified modules checkout. Set `SILK` to the Silk launcher if it is not on `PATH`. `compare.py` alternates launch order for `GFX_BENCH_RUNS` repetitions (default 6) and prints medians. It fails if more than 1.5% of the final pixels differ by more than 4 in a channel.

In `gfx/src/material.silk`, `GeometryKind.Plane.toU32()` returns 5, which selects the cone slice of the primitive mesh. The slices are ordered sphere, box, plane, torus, cylinder and cone, and the engine bindings map Plane to 2. The reference therefore draws the ground with `GeometryKind.Torus`, whose code 2 selects the plane slice.

## Results

Vel release 687, LLVM `-O3`, Mesa lavapipe on a shared 4-core Linux VM. Other builds were running, with a load average between 2 and 4. CPU is process CPU time. Lavapipe rasterizes on its own threads, so it includes the GPU work. Recording is the CPU time of the thread that encodes and submits.

| Median of 6, ms | Silk | Vel |
|---|---:|---:|
| Wall, 240 frames | 4525.96 | 4917.56 |
| Process CPU | 13377.52 | 13358.24 |
| Recording thread CPU | 23.44 | 17.97 |

In the final frame, 127 of 64,000 pixels differ, by at most 12 in a channel. Process CPU time is equal. Vel's wall time is 8.6% higher, which is within the variation seen on this loaded machine. Repeat the run on a quiet machine before concluding that there is a gap.

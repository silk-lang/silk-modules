# CPU benchmarks against Silk

These workloads compare the CPU parts of the 3D stack with the original
Silk modules at [f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx).
[reference](reference) holds the Silk programs and [cpu.vel](cpu.vel) the
matching Vel programs. Both print `name wall-ns cpu-ns checksum` per workload.

## Running

Install Silk with `silk/install.sh` and put its `bin` directory on `PATH`
(set `SILK_HOME` for a private prefix). From this directory:

```sh
python3 build-reference.py ../../../modules
vel build --backend=llvm -O3 -flto
taskset -c 2 python3 compare.py
```

The reference builder takes the path of a `silk-lang/modules` checkout and
defaults to one beside this repository. `compare.py` alternates the launch
order, takes medians over eight runs (`GFX_BENCH_RUNS` changes this) and
fails when a checksum differs. Float checksums allow a relative difference
of 1e-4.

## Workloads

| Name | Work |
|---|---|
| tracks | 400,000 evaluations of four 32-key tracks, alternating linear and cubic Bézier keys |
| spring | 2,000,000 analytic spring responses |
| matrices | 1,000,000 slerps, transform conversions, inverses and products |
| scene-update | 200 world transform updates of a 4,096-node tree after a root rotation |
| scene-extract | 200 view extractions with frustum culling over the same tree |
| bvh-build | 20 BVH builds over the 4,096 instances |
| bvh-cast | 4,096 rays against unit cube meshes through the BVH |
| shader-wgsl | 20,000 WGSL emissions of the Fresnel shader graph |
| extrude-text | 200 extrusions of "Silk Vel 3D" in the embedded Noto Sans subset |

Both sides of `extrude-text` use Silk's default curve tolerance of 0.35 em
and must produce the same triangle count, 1,732 per mesh.

## Results

Linux x86-64, Intel Xeon at 2.30 GHz, Vel release 687 at LLVM `-O3 -flto`
and Silk 0.1.0-dev.119 `--release`, eight interleaved runs on CPU 2, medians
in milliseconds. Five other build jobs shared the machine, so treat
differences under about 10 percent as noise.

| Workload | Silk CPU | Vel CPU | Vel/Silk |
|---|---:|---:|---:|
| tracks | 69.74 | 15.48 | 0.22 |
| spring | 84.19 | 45.25 | 0.54 |
| matrices | 145.65 | 100.62 | 0.69 |
| scene-update | 48.03 | 51.82 | 1.08 |
| scene-extract | 68.98 | 74.54 | 1.08 |
| bvh-build | 249.61 | 19.23 | 0.08 |
| bvh-cast | 9.39 | 9.57 | 1.02 |
| shader-wgsl | 41.77 | 13.35 | 0.32 |
| extrude-text | 16.99 | 15.83 | 0.93 |

The Silk `matrices` time moved between 95 and 146 ms across two builds of
the same reference source. Vel measured about 100 ms in both.
`extrude-text` was 1.21 with the earlier horizontal strip caps (2,900
triangles per mesh). It now uses Silk's ear clipping and flattening, and
the row above comes from a later run on Vel release 690 at a load average of
about 5.

Before these numbers, `matrices` took 1.47 times Silk's CPU time,
`scene-update` 1.32 and `bvh-cast` 1.22. The causes were:

- Passing a 64-byte `Mat4` by value through a call that LLVM does not inline
  costs about 10 ns on this machine, more than the arithmetic in a matrix
  product. The small matrix and ray helpers in [gfx_math](../../gfx_math)
  are now always inlined.
- `mat4Inverse` checked every entry with a loop that stayed slow even when
  inlined. It now tests one sum and has an inlined affine path.
- The affine normal matrix now uses Silk's single precision arithmetic.
- `slerp` used double precision `atan2` and a polynomial sine. It now uses
  Silk's single precision weights.
- Ray box tests divided twice per axis. A ray now reuses one reciprocal
  direction, and the triangle test one reciprocal determinant, as in Silk.

# CPU benchmarks against the original Silk

These workloads compare the CPU parts of the 3D stack with the original
the original Silk modules at [f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/gfx).
[reference](reference) holds the original Silk programs and [cpu.silk](cpu.silk) the
matching Silk programs. Both print `name wall-ns cpu-ns checksum` per workload.

## Running

Install the original Silk with `sh tools/install-original-silk.sh` from the repository
root, or set `ORIGINAL_SILK` to another copy. From this directory:

```sh
python3 build-reference.py ../../../modules
silk build --backend=llvm -O3 -flto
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

Both sides of `extrude-text` use the original Silk's default curve tolerance of 0.35 em
and must produce the same triangle count, 1,732 per mesh.

## Shaped text

`SILK_GFX_SHAPED=1 silk run --backend=llvm -O3` runs [shaped.silk](shaped.silk)
instead: 20 runs of `extrudeShapedTextToPbrMesh` per case on the typography
demo inputs, at the 0.18 curve tolerance the engine bindings use. The original Silk
side is [reference/shaped](reference/shaped) (`$ORIGINAL_SILK build --release
--ignore-warnings` there). Each case prints the triangle count, then the glyph
and line counts. Both sides must agree; `gfx/engine/example` asserts these
numbers.

| Case | Triangles | Glyphs | Lines | Original Silk CPU | Silk CPU | Silk/original |
|---|---:|---:|---:|---:|---:|---:|
| "WEBGPU 3D", 72 px, weight 750, 4 bevel segments | 27,276 | 9 | 1 | 73.70 | 67.67 | 0.92 |
| "Hamburge", 76 px, weight 400 | 32,646 | 8 | 1 | 72.96 | 57.96 | 0.79 |
| Paragraph, 18 px, 430 px wide, 2 segments | 279,884 | 141 | 3 | 1359.6 | 958.4 | 0.70 |
| Paragraph, 18 px, 200 px wide, weight 750 | 217,606 | 137 | 7 | 1082.1 | 593.9 | 0.55 |

Milliseconds for all 20 runs, single runs on the same shared machine as above.

## Results

Linux x86-64, Intel Xeon at 2.30 GHz, Silk release 687 at LLVM `-O3 -flto`
and the original Silk 0.1.0-dev.119 `--release`, eight interleaved runs on CPU 2, medians
in milliseconds. Five other build jobs shared the machine, so treat
differences under about 10 percent as noise.

| Workload | Original Silk CPU | Silk CPU | Silk/original |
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

The original Silk `matrices` time moved between 95 and 146 ms across two builds of
the same reference source. Silk measured about 100 ms in both.
`extrude-text` was 1.21 with the earlier horizontal strip caps (2,900
triangles per mesh). It now uses the original Silk's ear clipping and flattening, and
the row above comes from a later run on Silk release 690 at a load average of
about 5.

Before these numbers, `matrices` took 1.47 times the original Silk's CPU time,
`scene-update` 1.32 and `bvh-cast` 1.22. The causes were:

- Passing a 64-byte `Mat4` by value through a call that LLVM does not inline
  costs about 10 ns on this machine, more than the arithmetic in a matrix
  product. The small matrix and ray helpers in [gfx_math](../../gfx_math)
  are now always inlined.
- `mat4Inverse` checked every entry with a loop that stayed slow even when
  inlined. It now tests one sum and has an inlined affine path.
- The affine normal matrix now uses the original Silk's single precision arithmetic.
- `slerp` used double precision `atan2` and a polynomial sine. It now uses
  the original Silk's single precision weights.
- Ray box tests divided twice per axis. A ray now reuses one reciprocal
  direction, and the triangle test one reciprocal determinant, as in the original Silk.

## glTF load and seek

[gltf](gltf) compares loading and skinned seeking on a GPU device, since
the original Silk's loader uploads every mesh and image to a `ResourceStore` and its mixer
uploads the deformed vertices after each seek. The Silk program does the same
uploads through `gfx_render` with the original Silk's twelve float vertex layout.
[gltf/reference/main.silk](gltf/reference/main.silk) is the original Silk side and
[gltf/main.silk](gltf/main.silk) the Silk side. Two assets are used: the
skinned tower GLB both libraries build in memory (about 0.2 MB), and a
generated 160 by 160 ribbon (25,600 vertices, about 2 MB) with three
skinned joints, linear and step channels and two morph targets, written by
[gltf/make_ribbon.py](gltf/make_ribbon.py).

| Name | Work |
|---|---|
| gltf-load-tower | 400 loads of the tower, each into a fresh store with uploads |
| gltf-load-ribbon | 12 loads of the ribbon |
| gltf-seek-tower | 4,000 seeks of the tower clip with vertex uploads |
| gltf-seek-ribbon | 120 seeks of the ribbon clip with vertex uploads |

Load checksums hash instance, vertex and index counts. Seek checksums hold
the mean deformed position of the first mesh and match the original Silk within 1e-4
(they match bit for bit on this machine). The reference builder also writes
the ribbon to `gltf/fixtures`, which the Silk program reads. From `gltf`:

```sh
python3 build-reference.py ../../../../modules
silk build --backend=llvm -O3 -flto
VK_DRIVER_FILES=/opt/lavapipe/lvp_icd.json taskset -c 2 python3 compare.py
```

Any Vulkan driver works. Both sides go through Dawn, so the driver cost is
shared. Results on lavapipe (Mesa software Vulkan), same machine and
compilers as above, Silk release 690, load average about 0.5, eight
interleaved runs, medians in milliseconds:

| Workload | Original Silk CPU | Silk CPU | Silk/original |
|---|---:|---:|---:|
| gltf-load-tower | 18.33 | 11.91 | 0.65 |
| gltf-load-ribbon | 83.61 | 45.99 | 0.55 |
| gltf-seek-tower | 12.67 | 5.16 | 0.41 |
| gltf-seek-ribbon | 248.94 | 79.41 | 0.32 |

Wall times are within 0.1 ms of CPU times on every row.

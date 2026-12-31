# A drilled bracket and an open dye vat

From `solids/example` in a `silk-modules` checkout, run with Silk `13526-b15d44023c9f`:

```sh
silk run --target check -O3
```

This uses the CPU only. The first message is **an expected error**: [check.silk](check.silk) requests a zero cell size and checks for `InvalidGrid`. The program retries at 3 mm and 1.5 mm. Both bracket meshes should measure 160 mm across. The last line should end with `Both meshes passed.`

## Try a collision

In [parts.silk](parts.silk), two rounded blocks form an L. A smooth join adds material at the bend. Intersecting the result with the stock trims the bulge along the outer edges. One cylinder drills through the foot. Swapping X and Y turns the second drill through the upright. All dimensions are in metres, with Y up.

```silk
var field = try sampleBracket(heap, 0.0015)
var clearance = try field.distance({ 0.032, 0.012, 0 })
var surface = try s.mesh(heap, &field)
```

The point is on the axis of a 19 mm radius hole. An 8 mm radius sphere fits there; moving it 15 mm along X leaves only about 4 mm to the wall, so it collides. A negative distance means the center itself is in solid material. `openPath` probes both bores at intervals no larger than a cell. This is a discrete check, not a continuous collision solver. Interpolation and smooth blends can change the distance near contact.

The mesh uses the same samples. `checkMesh` compares its vertices with both the field and the original formula within one cell.

For the vat, the cutter starts 12 mm above the base and extends beyond the rim. Check the signs at the floor, wall, interior and mouth in `checkVat`. To try a finer grid, change its `0.0015` to `0.001` and rerun. Smaller cells keep the same physical dimensions but halving the cell size takes about eight times the field memory. Leave air around the part on every side or meshing reports `OpenBoundary`.

## Render both parts

Run `sh gpu/prepare.sh` once from the repository root to build Dawn. Then, from `solids/example`:

```sh
silk run --target picture -O3
```

This writes or replaces `parts.png` (1440 × 900) without opening a window. It needs a WebGPU adapter. [picture.silk](picture.silk) samples at 1 mm and passes the borrowed positions and triangle indices to `g.Geometry.from`, which copies them and computes smooth normals. Only the picture target imports `gfx3d`. No assets are required.

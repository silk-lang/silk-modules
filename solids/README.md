# Solids

Write one distance function for a part. Sample it once to get a collision field, then extract a triangle mesh from those same samples. The `solids` package depends only on `gfx_math` and the standard library. It needs no renderer, device or asset files.

From `solids/example`, run `silk run --target check -O3` to check a drilled L-bracket and an open vat with a solid floor. The [example](example/README.md) also has an optional `gfx3d` picture target.

## A plate with a through-hole

```silk
import solids as s
import gfx_math { Vec3 }
import std.mem { AllocRef }

fn bracket(point: Vec3) -> f32 {
  var stock = s.block(point, { 0.16, 0.04, 0.08 }, 0.006)
  var bore = s.cylinder(point.sub({ 0.04, 0, 0 }), 0.015, 0.08, 0)
  return s.subtract(stock, bore, 0.001)
}

fn make(heap: AllocRef) -> Result<s.Surface, s.SolidError> {
  var grid = try s.Grid.cover({ -0.10, -0.04, -0.06 }, { 0.10, 0.04, 0.06 }, 0.002)
  var field = try s.sample(heap, grid, bracket)
  var clearance = try field.distance({ 0.04, 0, 0 })
  return s.mesh(heap, &field)
}
```

The cutter is taller than the stock, so both ends emerge. At its axis `bracket` returns +15 mm: the point is in air. At the plate centre it returns −20 mm: the point is in material. `clearance` is about +14 mm because the 2 mm grid interpolates between samples off the axis. Keep `field` in the caller if you need more queries after meshing.

## Define the shape

Coordinates and distances are `f32` metres in a right-handed, Y-up world with −Z forward. A distance is negative inside, zero on the surface and positive outside. The primitives take a point relative to their **centre**, including the cylinder.

| Function returning `f32` | Meaning |
| --- | --- |
| `block(point, size, rounding)` | Full XYZ dimensions, with corners rounded inside those extents. |
| `cylinder(point, radius, height, rounding)` | Capped along Y, full height, rounded rims. |
| `sphere(point, radius)` | Radius from the origin. |
| `join(left, right, soft)` | Union of the two sampled distances. |
| `subtract(left, right, soft)` | Remove the right solid from the left. |
| `intersect(left, right, soft)` | Keep only the overlap. |

Use positive dimensions. Rounding ranges from zero to the smallest half-extent (for a cylinder, the smaller of radius and half-height). Use `soft = 0` for a sharp Boolean operation. A positive width blends where the two competing distances differ by less than `soft`; at a tie the result shifts by `soft / 4`. Blending can change thickness or close a narrow gap. Combinations and interpolated samples need not be exact Euclidean distances, even with sharp operations. Allow a resolution margin for collision tests.

Move a shape by subtracting its centre from the query point. For rotation and translation use `gfx_math`'s `Transform.fromPose` with a unit quaternion. To rotate the plate about Z by a quarter turn and place it at a new centre, change the import to `import gfx_math { Vec3, Transform, Quat }`. In `make`, replace the `grid`, `field` and `clearance` lines with these. The query point must move with the bore:

```silk
var pose = Transform.fromPose({ 0.2, -0.1, 0 }, Quat.fromAxisAngle(Vec3.unitZ(), 1.57079633))
var grid = try s.Grid.cover({ 0.16, -0.2, -0.06 }, { 0.24, 0, 0.06 }, 0.002)
var field = try s.sample(heap, grid, |point: Vec3| bracket(pose.applyInverse(point)))
var clearance = try field.distance(pose.apply({ 0.04, 0, 0 }))
```

The callback can be any `fn(Vec3) -> f32`, including a closure over parameters or a custom profile. It runs synchronously on the calling thread, once per centre on success, and is never retained. No points are skipped or substituted. For a positive uniform scale `factor`, use `bracket(local.scale(1.0f / factor)) * factor` to restore metre units. Nonuniform scaling does not preserve distance this way.

## Choose the grid

- `try Grid.fit(low, high)` defaults to a cell size of the longest span divided by 64.
- `try Grid.cover(low, high, cell)` keeps `low` fixed and rounds the upper faces out to whole cells, at least two per axis. Decimal rounding can add a cell. Check `grid.upper()` for the actual high corner.
- `try Grid.new(origin, cell, nx, ny, nz)` fixes the exact counts (`usize`) for matching another grid. The origin is the **low corner**, not the first sample. Each cubic cell has side `cell` metres.

Bounds must be finite and increasing. Use a positive normal `f32` cell size and a representable span. To keep neighbouring centres distinct, each bound's magnitude must be at most 4,194,304 cell widths. Rebase a faraway part near zero before sampling. The product of the counts is capped at 67,108,864. `grid.bytes()` is the exact field payload (`4 * nx * ny * nz`, at most 256 MiB), or zero for an invalid edited descriptor. Sampling rechecks the descriptor before allocating.

For a mesh, leave at least one full cell of air beyond every face of the shape, including after blending. Use several cells across the thinnest feature. Halving the cell size at fixed bounds costs about eight times the field storage and callback evaluations. To change resolution, sample a new grid using the same world-space function.

## Query or upload a field

`field.grid()` returns a copy of the grid used to sample it. Editing the copy has no effect on the field.

- `try grid.center(ix, iy, iz)` returns `origin + (index + 0.5) * cell` in world metres. `try field.at(ix, iy, iz)` returns the stored value at that centre. Indices start at zero and stop before `nx`, `ny`, `nz`.
- `try field.distance(point)` interpolates the eight neighbouring samples trilinearly. The outer half-cell along each axis holds its nearest centre's value constant through the box face. Beyond the closed box the query fails; it never invents a wall or extrapolates.
- `field.values()` borrows flat, read-only `&[f32]` distances in metres. X varies fastest, then Y, then Z: `(iz * ny + iy) * nx + ix`. Pair the values with `field.grid()` for upload. There is no padding or extra border. A solver using cell units must divide distances by `cell` explicitly.

## Extract and draw

`try s.mesh(heap, &field)` returns an independent `Surface` without reevaluating the formula. `positions()` and `normals()` borrow `&[Vec3]`; `indices()` borrows `&[u32]`, one outward counterclockwise triangle per triple. Positions are in world metres. Normals follow the sampled gradient, with a crossing direction as fallback. On the graphics side `g.Geometry.from(heap, surface.positions(), surface.indices())` copies the mesh and recomputes smooth normals; check the geometry and `scene.problem()` there.

Surface nets put one vertex near the mean of interpolated edge crossings in each mixed cube of samples. Zero counts as outside for crossings. The boundary check comes first: **every outer sample must be strictly positive**. Even with no negative samples, a zero on the boundary returns `OpenBoundary`. With a positive boundary and no negative samples, the result is an empty surface. No end caps are added.

Sharp corners round off, features and gaps thinner than about two cells can vanish or merge, and ambiguous saddle cells can give an edge more than two incident triangles. Use the field for collision, not a manifold assumption about the rendering mesh. The extractor does not convert scanned meshes.

Extraction counts crossings before allocating. Besides the field, the budget is 256 MiB for positions, normals, indices and two temporary XY layers: `24 * vertexCount + 4 * indexCount + 8 * nx * ny` bytes for a nonempty surface. An empty result needs no buffers. Count and extraction passes are linear in the grid size. Rendering copies, allocator overhead and any callback allocations are separate.

`Field` and `Surface` own their respective buffers. Keep each allocator alive at a stable address until its owners leave scope. Views expire with their owner. Drop the surface or field independently by leaving scope; reset an arena only after all its owners and views are finished. A failed operation drops its partial buffers and leaves existing inputs unchanged.

## Handle failures

The fallible calls return `Result<…, SolidError>`. Use `try` to propagate errors or print `problem.message()` in the `.Err(problem)` branch and correct the input before retrying.

| Error | Recovery |
| --- | --- |
| `InvalidGrid` | Check bounds, spacing, precision and the minimum of two samples per axis. |
| `TooLarge` | Increase cell size or reduce the domain before allocating. |
| `Allocation` | Supply more storage or use a coarser grid. |
| `InvalidDistance` | Fix a nonfinite callback result. Invalid primitive dimensions, rounding or smoothing return NaN, which propagates through the Boolean functions. |
| `OutOfBounds` | Check indices or use a finite world point within the actual grid faces. |
| `OpenBoundary` | Expand the bounds to add air. To deliberately trim a part, intersect it with a smaller box inside the grid. |
| `MeshLimit` | Reduce surface complexity or increase cell size to reduce extraction memory. |

## Verify

Run `silk test --backend=direct` and `silk test --backend=llvm` from `solids/`. The tests cover metre scale, exact centres, fractional interpolation, rigid placement, error recovery, allocation limits, winding, normals and mesh seams.

On an M1 Max with Silk `11966-ba5700315b13` at `-O3`, sampling the plate above on a 128³ grid spanning −0.1 to +0.1 m on every axis took 60.6 ms direct and 33.8 ms LLVM (median of five after one warm-up, excluding meshing). The field requested one 8 MiB allocation. These are measurements for this formula, not a bound on custom callbacks.

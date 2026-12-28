# Liquid frames

Use `liquid` to inspect a volume on the CPU, extract a preview mesh or play back a recorded flow. It depends on `solids` and `gfx_math`, not a GPU, renderer or physics engine. For a running simulation, use [liquid_gpu](../liquid_gpu/README.md). For recording, reopening and seeking, see [Replay](REPLAY.md).

## First frame

Create a sibling directory next to `liquid` and `solids` with this `silk.toml`:

```toml
[package]
name = "inspect_volume"
source = "."

[dependencies]
liquid = { path = "../liquid" }
solids = { path = "../solids" }
```

Put this in `main.silk` and run `silk run --backend=direct`. It checks a two-litre sample containing half a litre of dye equivalent and extracts a closed surface.

```silk
import liquid
import solids { Grid }
import std.io
import std.mem { AllocRef, makeSystemAllocator }

fn inspect(heap: AllocRef, grid: Grid) -> Result<bool, liquid.FrameError> {
  var frame = try liquid.Frame.new(heap, grid)
  try frame.set(3, 1, 2, { 2, 0.25, { 0, -0.4, 0 } })
  var cell = try frame.at(3, 1, 2)
  var stats = frame.stats()
  var skin = try liquid.surface(heap, &frame, 0.5)
  return .Ok(cell.velocity.y < 0 && skin.indices().len == 36
    && stats.dyeVolume > 0.000499 && stats.dyeVolume < 0.000501)
}

fn main() -> i32 {
  var system = makeSystemAllocator()
  var grid = match Grid.new({ -0.2, 0, 0.1 }, 0.1, 5, 4, 6) {
    .Ok(value) => value,
    .Err(problem) => {
      io.eprintln(problem.message())
      return 1
    },
  }
  match inspect(AllocRef.from(&mut system), grid) {
    .Ok(ok) => {
      if (ok) {
        io.println("Volume checked")
        return 0
      }
    },
    .Err(problem) => { io.eprintln(problem.message()) },
  }
  return 1
}
```

Change the dye from `0.25` to `1.1` to see `InvalidDye`'s recovery message. Setting it back to `0.25` restores the expected result. To see a boundary error, move both calls from column `3` to `4`.

## Coordinates and values

| Value | Contract |
| --- | --- |
| `frame.grid()` | Copy of the [solids grid](../solids/README.md). Right-handed world metres, Y up, −Z forward. `origin` is the low corner, `cell` the cubic spacing. |
| `try frame.at(ix, iy, iz)` | Zero-based cell at `origin + (index + 0.5) * cell` on each axis, exactly `try grid.center(ix, iy, iz)`. |
| `frame.cells()` | Borrowed `&[Cell]`, X fastest then Y then Z. Flat index `(iz * ny + iy) * nx + ix`, no border. |
| `Cell.fill` | Finite nonnegative `f32` volume divided by cell volume. Values above one are retained, not clipped. |
| `Cell.dye` | Finite `f32` concentration in `[0, 1]`, not the amount of dye in this cell. |
| `Cell.velocity` | Finite `gfx_math.Vec3` mass-weighted world velocity in m/s, not a per-step displacement or momentum. |
| Vacuum | New and cleared frames have zero in all five components. A cell with zero fill must have zero dye and zero velocity. |

`frame.stats()` returns `Stats`: `volume = sum(fill) * cell³` and `dyeVolume = sum(fill * dye) * cell³` in m³, dimensionless `peakFill` and `maxSpeed` in m/s. Volumes and speed use `f64`; peak fill uses `f32`. For a constant fluid density in kg/m³, multiply the volumes by that density to get mass and tracer-equivalent mass. The volume-weighted mean dye is `dyeVolume / volume` when wet.

## Reuse and interpolation

The frame owns a single buffer and copies its grid. `try liquid.frameBytes(grid)` validates a possibly edited grid before allocation: at least two centres per axis, finite resolvable spacing and bounds, at most 13,421,772 cells (20 bytes each, 256 MiB cap). Keep the allocator alive and stationary until its frames and surfaces leave scope. End all borrowed views before mutating or dropping the owner. `frame.clear()` resets to vacuum without releasing storage.

Use `try frame.checkGrid(walls.grid())` to check a `solids.Field` or another source. Origin, spacing and dimensions must match exactly. For a bulk update, `try frame.replace(cells)` validates the length and every cell before copying, without borrowing the input afterward. Check the source grid separately: a slice has no transform. `try frame.set(ix, iy, iz, cell)` edits one sample. A rejected edit leaves the frame intact. `cell.valid()` checks an individual value without modifying anything.

`try frame.sample(point)` interpolates the eight nearest centres. The outer half-cell holds the nearest value up to the closed box faces. Nonfinite points and points outside that box fail. `try output.interpolate(&left, &right, fraction)` updates an already allocated third frame on the same grid. The fraction is `f64` in `[0, 1]`; both endpoints copy exactly. Neither operation allocates. Sampling is constant time; replacing, clearing, interpolating whole frames and computing statistics are linear in the cell count.

Both blends weight fill, `fill * dye` and `fill * velocity` in `f64`, then divide the last two by the blended fill before storing `f32`. A result that rounds to zero fill is vacuum. For example, halfway between vacuum and a wet cell, the wet cell's fill halves while its concentration and velocity stay the same. This assumes constant density and interpolates fields on a fixed grid; it does not advect particles or advance a solver.

A frame has no clock. Use the solver's step count for live snapshots, or the take's absolute indices `[first, end)`, origin and rate for playback. Both `solver.readInto(&mut frame)` and `clip.frameInto(index, &mut frame)` reuse an existing frame. A clip is not a solver checkpoint. Importers must supply all five components in the stated units; don't infer missing velocities from fill or silently substitute zero.

## Preview and recovery

`try liquid.surface(heap, &frame, threshold)` extracts `fill > threshold` via `solids.mesh`. This is a fill isosurface, not a signed distance or a conserved volume measurement. Equality is outside for crossings, but every outer sample must be **strictly below** the finite positive threshold. An empty frame yields an empty mesh. Thin details and sharp corners can disappear; the result need not be manifold. The independent `solids.Surface` exposes world `positions()`, outward `normals()` and triangle `indices()`. Drop it separately; further updates to the frame do not change it.

Preview uses a temporary `4 * nx * ny * nz` byte scalar field plus the [solids mesh budget](../solids/README.md) of 256 MiB for geometry and scratch. Frame and preview limits exclude allocator overhead, replay scratch and renderer copies.

`FrameError.message()` describes how to retry. `Grid.new` reports `SolidError` separately. No frame operation falls back to a different resolution.

| Error | Fix |
| --- | --- |
| `InvalidGrid`, `TooLarge`, `Allocation` | Check origin and spacing, reduce resolution or supply more memory. |
| `GridMismatch`, `LengthMismatch`, `OutOfBounds` | Match the full grid, pass one value per cell and check index or world bounds. |
| `InvalidFill`, `InvalidDye`, `InvalidVelocity`, `InvalidVacuum` | Correct the channel indicated by the error. Check a batch with `cell.valid()` to locate malformed cells. |
| `InvalidFraction` | Supply a finite fraction from zero to one. |
| `InvalidThreshold`, `OpenBoundary`, `MeshLimit` | Choose a positive finite threshold, leave dry space at the edges or coarsen the preview. No caps are added. |

## Verification

From `liquid/`, run `silk test --backend=direct` and `silk test --backend=llvm`. Tests exercise asymmetric grid placement against a collision field, affine dye and momentum, vacuum and overfill, invalid input, allocation failure, buffer reuse, preview and replay.

On an Apple M1 Max with Silk `11966-ba5700315b13` at `-O3`, the 128³ fixture below gave these medians in milliseconds (five runs after one warm-up, excluding setup):

| Backend | Validate and replace | Statistics | Interpolate | Preview |
| --- | ---: | ---: | ---: | ---: |
| direct | 5.32 | 2.74 | 11.21 | 24.82 |
| LLVM | 8.39 | 2.70 | 6.79 | 14.73 |

Each frame requested 40 MiB. In a separate run with `MeteredAllocator`, the three frames plus preview peaked at 138,921,136 requested bytes on both backends, with zero live bytes after `inspect` returned. This is not process RSS. Mesh time and space depend on the shape.

<details>
<summary>Benchmark recipe for 128³ cells</summary>

Use the first example's manifest and `main`, changing the dimensions to `128, 128, 128`. Add `import std.time { Instant }` and replace `inspect` with this version. Run `silk run -O3 --backend=direct` and `silk run -O3 --backend=llvm`. Each line gives nanoseconds for replace, statistics, interpolation and preview, respectively. Discard the first line and take the median of each column.

```silk
extern fn printf(format: *const char, ...) -> i32

fn inspect(heap: AllocRef, grid: Grid) -> Result<bool, liquid.FrameError> {
  var left = try liquid.Frame.new(heap, grid)
  var right = try liquid.Frame.new(heap, grid)
  var output = try liquid.Frame.new(heap, grid)
  for (var iz: usize = 1; iz < 127; iz++) for (var iy: usize = 1; iy < 127; iy++) {
    for (var ix: usize = 1; ix < 127; ix++) {
      try left.set(ix, iy, iz, { 0.5, 0, { 0, 1, 0 } })
      try right.set(ix, iy, iz, { 1.5, 1, { 2, -1, 0 } })
    }
  }
  for (var pass: usize = 0; pass < 6; pass++) {
    var clock = Instant.now()
    try output.replace(left.cells())
    var copyTime = clock.elapsed().asNs()
    clock = Instant.now()
    var stats = output.stats()
    var statsTime = clock.elapsed().asNs()
    clock = Instant.now()
    try output.interpolate(&left, &right, 0.5)
    var blendTime = clock.elapsed().asNs()
    clock = Instant.now()
    var mesh = try liquid.surface(heap, &output, 0.5)
    var meshTime = clock.elapsed().asNs()
    if (stats.peakFill != 0.5 || mesh.indices().len == 0) return .Ok(false)
    unsafe { _ = printf("%llu %llu %llu %llu\n", copyTime, statsTime, blendTime, meshTime) }
  }
  return .Ok(true)
}
```

</details>

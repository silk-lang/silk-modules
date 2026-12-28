# Water on moving cloth

`exchange` is a CPU model for catching, carrying and shedding water on one moving `physics.Soft` sheet. Use it to ask how much a hit moves the cloth and where the water goes. A parcel is a point carrying mass and momentum, not a resolved drop surface. No renderer, GPU, files or global allocator are required.

## Catch 35 mg

Use Silk 11966 with its matching standard library. Create a sibling directory beside `exchange`, `physics`, `gfx_math` and `solids`. Give it this `silk.toml`:

```toml
[package]
name = "catch_water"
source = "."

[dependencies]
exchange = { path = "../exchange" }
physics = { path = "../physics" }
gfx_math = { path = "../gfx_math" }
solids = { path = "../solids" }
```

Put this in `main.silk`. Run `silk run --backend=direct -O3` or `silk run --backend=llvm -O3`. A parcel starts 4 cm in front of a 24 × 9 cm sheet, moving toward it at 1 m/s. After 50 ms you should see `Caught water`.

```silk
import exchange as x
import gfx_math { Transform }
import physics as p
import solids { Grid }
import std.io
import std.mem { AllocRef, makeSystemAllocator }

fn catchWater(heap: AllocRef, grid: Grid) -> Result<x.Ledger, x.Error> {
  var sheet = p.Soft.cloth(heap, Transform.identity(), 0.24, 0.09, 24, 9)
  var world = p.World.new(heap)
  if (sheet.failed() || world.failed()) return .Err(.Allocation)
  if (!sheet.pinCorners(.Top)) return .Err(.Sheet)
  var cfg = x.Config.new(grid)
  var run = try x.Session.new(heap, &sheet, cfg)
  try run.emit({ 0, 0, 0.04 }, { 0, 0, -1 }, 35e-6)
  for (var tick = 0; tick < 12; tick++) {
    try run.step(&mut sheet, &mut world, 1.0f / 240)
  }
  return .Ok(run.ledger())
}

fn main() -> i32 {
  var system = makeSystemAllocator()
  var grid = match Grid.new({ -0.2, -0.2, -0.2 }, 0.01, 40, 40, 40) {
    .Ok(value) => value,
    .Err(issue) => {
      io.eprintln(issue.message())
      return 1
    },
  }
  match catchWater(AllocRef.from(&mut system), grid) {
    .Ok(book) => {
      if (book.hits == 1 && book.retained > 0) {
        io.println("Caught water")
        return 0
      }
    },
    .Err(issue) => { io.eprintln(issue.message()) },
  }
  return 1
}
```

Change the mass to `0` to see the diagnostic, then try `50e-6` (50 mg). To isolate the response, set `cfg.mode = .OneWay` before `Session.new`: water still hits and drains but cannot change the sheet. For a dry control omit the emission and inspect the sheet rather than testing for a hit. Use the **same** cloth setup, emitter, time step and world in comparisons. See [scarf](scarf/README.md) for a side hit and [sling](sling/README.md) for a collecting trough. In either example directory `silk run -O3 -- check` runs without graphics.

## Integrate an existing sheet

1. Construct an intact rectangular `Soft.cloth`. Finish shaping, dry mass profiles and fixed pinning first. Use the same sheet storage throughout. Do not change its topology, pins or inverse weights, enable tearing, add body ties or share the sheet with another session. Keep the allocator alive until all its users leave scope. `Session.new` copies the config and reserves its own storage; the caller owns the sheet and world.
2. Call `emit(position, velocity, kg)` at a step boundary. It returns a positive `u64` ID, not a slot index. For a fixed [wetness](../wetness/README.md) → [drops](../drops/README.md) source, consume each release **once**: map its depth and downward velocity into world coordinates and submit its mass at the chosen boundary. Keep the original source ID and clock yourself. Sampling a shutter or reading a ledger must not emit again.
3. Replace the usual `sheet.step` with `run.step(&mut sheet, &mut world, dt)`. This advances the sheet exactly once, not the entire rigid world. Use `sheet.sheet().positions` for the current geometry. Do not step the sheet again to draw it. Start with 240 Hz; compare a second rate for your load and cloth settings. A smaller outer step also changes how the cloth solver's own substeps behave.
4. For a new take rebuild the **sheet, world and session** from their original inputs, including wind and solver settings. Reapply accepted emissions in order. Clearing only the water would leave cloth velocities, masses and solver history from the previous take.

### Units and bounds

World space is right-handed with +Y up and −Z forward. Use finite metres, seconds and kilograms. Positions and velocities are `gfx_math.Vec3` (`f32`); `dt` is `f32`. Density, retention, drain length, mass and elapsed ledger time are `f64`.

| Setting | Default and checked range |
| --- | --- |
| `cfg.grid` | Required `solids.Grid`: at most 4,194,304 cells; spacing 1 µm to 1 km. Low corner inclusive, `grid.upper()` exclusive. This bounds free water, not cloth motion. |
| `cfg.mode` | `.Coupled` changes inertia and velocity. `.OneWay` changes neither. |
| `cfg.capacity` | 256, from 1 to 4096. Flying **plus waiting** parcels occupy slots. Permanently absorbed water needs no slot. Cloth limit: 16,384 nodes. |
| `cfg.retention` | 0.02 kg/m², from 0 to 1000. Storage per unit of flat rest area, not stretched area. |
| `cfg.drainLength` | 0.002 m, from 0 to 100. Controls the wait for excess to pass through the sheet. |
| `cfg.density` | 1000 kg/m³, from 100 to 10,000. Converts mass to volume for frame inspection only. |
| Emission | 1e−12 to 1 kg, speed at most 100 m/s, position inside the grid. |
| Step | 1 µs to 1/30 s, through 3600 s accumulated time; `world.settings().gravity` magnitude at most 1000 m/s². |

`cfg.validate()` checks configuration without allocating. The limits guard inputs; they do not guarantee a stable cloth under arbitrary forces or loads.

## Follow the water

`run.ledger()` returns a snapshot. Check **supplied = retained + inFlight + lost** (kg, relative tolerance 1e−8; zero when dry). `retained` includes absorbed water **and** excess waiting to drain. `lost` is cumulative mass that exited the domain. `returned` is cumulative **throughput** from cloth back into flight, not a fourth stock. A parcel can hit again, so `hits` may exceed the emission count and `returned` may exceed `supplied`. `steps` and `time` count successful advances.

- `run.held()` borrows kg per node in sheet order. `run.dryMass(index)` returns the original free-node kg, or zero for a pin or out-of-range index.
- `run.parcels()` borrows only free parcels (`position`, `velocity`, `mass`, `id`, `returned`). A shed parcel keeps its ID, has `returned = true` and may be lighter. Copy values before the next mutation; order and slice length can change.
- For a [liquid frame](../liquid/README.md) add `liquid = { path = "../liquid" }` and `import liquid`. Allocate `liquid.Frame.new(heap, cfg.grid)` once (handle `liquid.FrameError` separately). `try run.readInto(&mut frame)` replaces its contents with **free water only**, without consuming a step or a parcel. Check `frame.stats().volume * cfg.density` against `inFlight` allowing for `f32` cells. Fill is volume/cell volume (can exceed one), velocity is mass weighted and dye is the returned mass fraction. The grid does not drive collisions or apply pressure.

### What happens in a step

The cloth advances under the previous load. Free parcels take a gravity kick then drift. Each segment is tested against the actual triangles moving linearly from old to new positions. The earliest in-domain crossing wins, including a shared edge only once. A new emission on the face can hit immediately; a returned parcel skips the start contact. Tangency, degenerate triangles and unresolved motion inside a step are not reliable contacts.

The hit distributes mass by barycentric weights. In coupled mode each free node mixes its old mass `M` and incoming share `dm` inelastically: `v_new = (M v_old + dm v_in) / (M + dm)`. Its inverse mass changes for subsequent cloth solves. Pins stay fixed. The amount that can stay permanently is limited by the first participating node to fill its rest-area allowance, counting existing loads. The excess rides at the same material point. Starting with zero speed, a drainage clock integrates distance under the magnitude of gravity. At constant nonzero gravity the delay is `sqrt(2 * drainLength / |g|)` rounded up to whole steps after contact. Zero length permits immediate shedding; zero gravity holds the excess. This is a delay model, not lateral wicking.

Shedding debits the donor nodes and uses their current interpolated position and velocity, not the drainage clock speed. Outside the grid the shed mass goes straight to `lost`; otherwise it moves again on the next tick. There is no parcel pressure, splash, surface tension or moving contact-line model.

Impulse fields are cumulative `Vec3` in kg·m/s. `suppliedMomentum` and `lostMomentum` follow the corresponding flows. `gravityImpulse` counts free-flight kicks only. `impactImpulse` is the impulse to pre-existing free nodal mass, `dm (v_in − v_new)`. `supportImpulse` records incoming momentum at coupled pins. `passiveImpulse` records all incoming momentum ignored in `.OneWay`. These do **not** sum to a full rigid-world balance: constraint reactions, cloth gravity, damping and wind are not in this ledger.

## Recover and test

Inspect `issue.message()` on an `x.Error`. Correct bad config, grid, size or allocation before construction. Failed emissions (`.Mass`, `.Outside`, `.Velocity`, `.Capacity`) do not charge the ledger or consume an ID. For `.Capacity` wait for an available slot, or replay with a larger capacity to preserve the dose time. Retry `.Frame` with the matching grid. Correct a bad step interval, gravity or sheet before trying that step again.

If `run.failed()` is true, motion began before an allocation or numerical failure. Discard the partial state: further mutations return `.ResetRequired`. Recreate all three objects and replay with enough memory or better resolved motion. Also rebuild a failed `Soft` or `World`; never keep advancing a failed owner. The session cannot roll back an external solver.

From this directory run `silk test --backend=direct -O3 --cfg allocChecks -- --no-cache` and repeat with `--backend=llvm`. These are CPU tests, separate from the example pictures.

### Measure a small take

Run `silk test --backend=direct -O3 -- --no-cache` to build the test executable. Then run `EXCHANGE_BENCH=1 .silk-cache/out/exchange --no-cache --filter=steady` and repeat after building with LLVM. The environment variable only enables timing output in this test. It advances a 9 × 9 node sheet for 240 ticks at 240 Hz, emits 24 × 35 mg and reads a 16³ frame every tick. On an M1 Max with Silk 11966, this took about 28 ms direct and 15 ms LLVM. Both reported 41 hits and 840 mg accounted for: 41.713 mg retained, 140 mg in flight and 658.287 mg lost.

The session alone reserved 77,596 bytes at the default capacity and needed no further allocations. This excludes the caller's sheet, world, physics worker scratch and frame. Session storage scales with nodes, triangles and capacity. In the worst case each free parcel tests every triangle per step. Frame readback also clears the entire grid, so skip it if only the ledger or parcel list is needed.

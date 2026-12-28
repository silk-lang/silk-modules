# Wetness on a fixed surface

Deposit a measured mass of liquid on a rectangular patch. `Film` spreads it along and across fibres, moves mobile liquid downhill, and reports both **wetness for a material** and **kilograms for accounting**. It runs on the CPU with `gfx_math`; it needs no renderer, GPU, physics world, file, or global initialization.

## First result

From `wetness`, run either generated example. `check` does not open a graphics device or write files.

```sh
(cd stone && silk run --backend=direct -O3 -- check)
(cd fabric && silk run --backend=direct -O3 -- check)
```

The [stone example](stone/README.md) reverses the slope and measures spreading and runoff. The [fabric example](fabric/README.md) rotates the fibres without changing the dose. Both include optional renders using their own material responses.

To use only the simulation in a sibling package, add `wetness = { path = "../wetness" }` under `[dependencies]`. Here is a complete helper for a horizontal 80 × 60 mm stone patch. It adds 0.2 mg in a 4 mm radius, advances 1/60 s and returns centre wetness:

```silk
import wetness as wet
import std.mem { AllocRef }

fn probe(heap: AllocRef) -> Result<f32, wet.WetError> {
  var cfg = wet.Config.stone(80, 60, 0.001)
  var film = try wet.Film.new(heap, cfg)
  try film.deposit({ 0.04, 0.03 }, 0.004, 2e-7)
  try film.step(1.0 / 60)
  return film.sample({ 0.04, 0.03 })
}
```

Expect a value strictly between zero and one. Increase the mass and the material can reach full wetness while the stored mass keeps increasing. To make the same patch slope toward its low V edge by 30°, set `cfg.v = { 0, 0.5, -0.8660254 }` **before** creating the film. To keep liquid on the patch, set `cfg.open = false`.

## Measure a section of a draining edge

The same calls work on vertical fabric. Here the fibres run up the V axis, gravity points down it, and there is no pinned layer. Each successful `step` publishes a new interval. This helper sums the central 8 mm of the bottom edge for one second, once per interval:

```silk
fn collect(heap: AllocRef) -> Result<f64, wet.WetError> {
  var cfg = wet.Config.fabric(80, 60, 0.001)
  cfg.angle = 1.5707963267948966
  cfg.retention = 0
  var film = try wet.Film.new(heap, cfg)
  try film.deposit({ 0.04, 0.01 }, 0.003, 1e-5)
  var received: f64 = 0
  for (var tick = 0; tick < 120; tick++) {
    try film.step(1.0 / 120)
    var strip = film.outlet(.LowV)
    for (var col: usize = 36; col < 44; col++) received += strip[col]
  }
  return .Ok(received)
}
```

The return value is **kg**, not kg/s. The four strips together account for `Step.runoff`; the selected portion is only part of that total. Divide an increment by `end - start` for an interval-average flow rate. Step at the time resolution needed by the receiver: an increment does not reveal the exact instant of crossing inside a step.

- `step(dt)` returns `Step { id: u64, start: f64, end: f64, runoff: f64, substeps: u32 }`. `lastStep()` returns the same record. IDs start at 1; before stepping or after reset the record is all zero.
- `outlet(.LowV)` and `.HighV` have `nx` entries ordered by increasing U. `.LowU` and `.HighU` have `ny` ordered by increasing V. Entry `i` spans `[i * cell, (i + 1) * cell]` along that edge. A corner can contribute to two different edges. Each strip integrates **all** internal substeps of the last successful call.
- Reading does not consume an increment. Process it on successful advance, **not** on material sampling or rendering. If the reader may run more than once, ignore ID 0 and already processed IDs, and detect gaps. Read or copy each new strip before the next successful step; this is not a queue. Start a new sequence on `reset()`. Deposits and failed operations leave the last interval and strips intact.
- `ledger()` returns `Ledger { supplied, retained, runoff, time, steps }`. The first three are cumulative supply, **current** mass on the surface and cumulative discharge in kg; `time` is seconds and `steps` counts successful calls. `retained` sums actual cell masses, not a residual. Check `supplied ≈ retained + runoff`, not the sum of shader samples.

## Configure and inspect

Both presets take `nx: usize`, `ny: usize`, `cell: f64`. Field values are uniform across a patch. The presets are illustrative coefficients, not measured material constants. `Film.new` validates and copies the descriptor. `film.config()` returns a copy. Construct another film to change the grid or coefficients; `reset()` reuses storage with the same configuration and clears the clock, all mass and all outlets.

| Field | Stone | Fabric | Meaning and range |
| --- | --- | --- | --- |
| `nx`, `ny` | caller | caller | 2–65,536 per axis, at most 4,194,304 cells total |
| `cell` | caller | caller | square pitch, 1e−7–1000 m |
| `u`, `v` | +X, −Z | +X, +Y | perpendicular `gfx_math.Vec3` world directions; squared lengths within 1e−5 of 1 and absolute dot ≤1e−5 |
| `gravity` | (0, −9.81, 0) | same | world acceleration, length ≤1000 m/s²; right-handed, +Y up, −Z forward |
| `speed` | 0.095 | 0.02 | drift at 1 g along a vertical surface, 0–1000 m/s |
| `along`, `across` | 16e−6, 16e−6 | 16e−6, 1e−6 | diffusivity parallel and perpendicular to the fibre, each 0–100 m²/s |
| `angle` | 0 | 0 | radians from +U toward +V, ±1e6; see stencil condition below |
| `retention` | 0.012 | 0.03 | mass per area pinned against **drift**, 0–1e6 kg/m² |
| `saturation` | 0.08 | 0.11 | mass per area at material wetness 1, 1e−12–1e6 kg/m² |
| `open` | true | true | allow outward drift on all downhill edges; false reflects it. Diffusion never leaves the patch. |

All scalar physical inputs are finite `f64` except the `f32` components of `gfx_math` vectors. Use **metres**, not normalized UVs: the patch is `[0, nx * cell] × [0, ny * cell]` in material space. Row zero is low V. Cell `(i,j)` has centre `((i+0.5)*cell, (j+0.5)*cell)`; `film.cells()[j * nx + i]` holds **kg**, U fastest. Convert texture coordinates explicitly, including any V reversal needed by the image convention.

`deposit(point: Vec2, radius: f64, kg: f64)` accepts zero mass as a checked no-op or a positive dose ≥1e−250 kg, with cumulative supply ≤1e9 kg. Radius zero splits the dose bilinearly between neighbouring centres. A disk must fit completely and have radius at least one cell. Its weights are `(1 − distance²/radius²)²` at centres inside the disk, normalized to the full dose. No silent clipping. Footprint and patch bounds are inclusive, rounded to the `f32` coordinate type; the next representable point outside fails. Rounded cell centres select that exact cell. Between outer centres and faces the nearest centre is extended to the edge.

`sample(point)` returns `Result<f32, WetError>`: each cell's response is `min(1, kg / (saturation * cell²))`, then the four responses are bilinearly interpolated. Only this visual response saturates. Change the wet-to-dry colour or roughness mapping without altering transport. The package does not own a material or a texture. `cells()` and `outlet()` are borrowed read-only slices of `f64`; copy required data before mutation or drop. Descriptors, step records and ledgers are values.

## Transport and cost

Drift velocity is `speed * (gravity·u, gravity·v) / 9.81`. An upwind transfer uses only mass above `retention * cell²`. Symmetric diffusion uses **all** mass, including pinned water. A point under the retention threshold may therefore still spread. With no gravity projection, or `speed = 0`, there is no runoff. With zero diffusivities, a fully retained point stays still. There is no evaporation or hidden sink.

For the 2D diffusion tensor `D = across I + (along − across) f fᵀ`, with `f = (cos(angle), sin(angle))`, the nonnegative stencil needs `|Duv| ≤ min(Duu,Dvv)` (roundoff tolerance `1e−14 * (along + across)`). It uses the two axes with weights `Duu − |Duv|`, `Dvv − |Duv|` and the signed diagonal with weight `|Duv|`. A 4:1 ratio works at every angle; the 16:1 fabric preset works on axes and diagonals, but **not** at π/8. Reduce contrast or choose a supported orientation if `preflight()` returns `Stencil`. The solver never silently rotates the fibres.

`try cfg.preflight()` returns `Budget { bytes: usize, maxDt: f64 }` **without allocation**. `bytes = 16 * (nx*ny + nx + ny)` covers both mass buffers and the four strips, excluding fixed descriptors and allocator overhead. `maxDt` is the maximum one-substep duration in seconds, capped at 3600. For pitch `h` and drift `(a,b)`, the total outgoing rate is `2*(Duu + Dvv − |Duv|)/h² + (|a| + |b|)/h`. A substep transfers at most 0.8 of the available mass by this bound. Each exchange debits and credits the same amount, using the preceding state to calculate flux.

`step(dt)` uses `ceil(dt / maxDt)` equal substeps, at most 4096 per call. Use 1e−18–3600 seconds and ensure the accumulated `f64` clock actually advances and remains ≤1e9 seconds. Shorter steps can change numeric diffusion; compare the result at your production pitch and rate. Stability alone is not convergence. Work is proportional to cells × substeps. A point or sample is O(1), a disk visits its bounding box twice, and a ledger scans the grid. Only construction allocates. Keep the allocator alive and at a stable address until the film drops.

## Recovery and scope

Fallible operations return `Result<…, WetError>`; `error.message()` describes a correction. Invalid configuration or `Allocation` fails construction without a partial film. `Point`, `Footprint` and `Mass` reject the deposit without modifying the field. `Time` or `StepLimit` rejects the advance **before** changing the clock, mass or outlets. Split an oversized interval into shorter calls and account for every returned interval. A bad sample never changes the simulation.

This is a fixed flat patch in material coordinates with constant coefficients and square cells. It is not a curved-surface solver, a bulk fluid, drop formation, moving cloth, dye transport or two-way coupling. For migration from painted masks, interpret the scalar as a material response only; choose a physical mass and area explicitly. For replay, reset and repeat the same deposits and steps or keep your own snapshots. No hidden clock, cache or inferred 3D projection is provided.

## Verification

From `wetness` with Silk 11966:

```sh
for backend in direct llvm; do
  silk test --backend="$backend" -O3 --cfg allocChecks -- --no-cache
  WETNESS_BENCH=1 /usr/bin/time -l .silk-cache/out/wetness --no-cache
done
```

The test-only variable prints the 96 × 64 sustained-feed measurement (1000 steps at 1 ms, including dosing and outlet reads). On an Apple M1 Max, macOS, this took about 46–51 ms with 100,864 requested bytes and no output files. The 10 mg supply ended as about 2.549 mg on the patch and 7.451 mg discharged. Tests independently sum cell and outlet masses to 1e−8 relative tolerance, check dry and retained limits, signed covariance at two rates and resolutions, reversed slopes, all four exits, allocation refusal, retries and reset. The CPU model does not promise bitwise identity across hardware or math libraries.

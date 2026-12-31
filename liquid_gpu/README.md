# GPU liquid

Pour a dyed jet into a tank, inspect the flow, or save snapshots for [CPU playback](../liquid/REPLAY.md). This opt-in native WebGPU solver transports particles through a fixed 3D grid. It does not depend on a renderer. For a wave surface and buoyancy use `physics.Water` instead.

## First run

Use Silk `13526-b15d44023c9f`. From the `silk-modules` root on macOS:

```sh
sh gpu/prepare.sh
export SILK_DAWN="$PWD/build/gpu/libsilk_dawn.dylib"
cd liquid_gpu/example
silk run --target tiny -O3 -- "$SILK_DAWN"
```

The [GPU guide](../gpu/README.md) describes the native library build for other hosts. Pass the path explicitly: the solver never reads the environment. The tiny program prints the allocation estimate, then simulates one second (about 720 mL water, 504 mL dye-equivalent). The [tilted spout](example/README.md) adds a rounded tank, records 13 samples and renders the same take under two lights.

In your own manifest add `liquid_gpu`, `liquid` and, for walls, `solids` as path dependencies. With the packages beside your project, use e.g. `liquid_gpu = { path = "../liquid_gpu" }` under `[dependencies]`.

```silk
import liquid_gpu as water
import liquid
import std.mem { AllocRef }

fn pour(heap: AllocRef, library: str) -> Result<liquid.Frame, water.WaterError> {
  var cfg = water.Config.tank()
  var cost = try cfg.preflight()
  if (cost.gpuBytes > 32 * 1024 * 1024) return .Err(.Capacity)
  var solver = try water.Solver.open(heap, library, cfg)
  try solver.step(cfg.hz)
  return solver.frame(heap)
}
```

The returned frame owns a copy. After `pour` returns, the solver and its device are gone; `frame.stats()` still reports `volume` and `dyeVolume` in m³, dimensionless `peakFill` and `maxSpeed` in m/s. Keep the allocator alive at a stable address through the last owner. Use `try solver.readInto(&mut frame)` to reuse an allocation; on error the old frame is unchanged.

## Configure the same solver

`Config.new(grid, hz, capacity)` starts empty, with no source, no internal solids and a closed domain. Pass a [solids.Grid](../solids/README.md): lower corner in metres, cubic cells, right-handed Y up, forward −Z. Samples are at cell centres. X is fastest, then Y, then Z. The six domain faces sit **two cells inside** the grid to leave room for the transfer stencil. A wall field must have exactly this grid; negative distances are solid. `walls` borrows the field only during upload and converts metres to cell widths. Use walls several cells thick and check that the spout clears them.

```silk
import liquid_gpu as water
import solids
import std.mem { AllocRef }

fn tilted(heap: AllocRef, library: str, tank: &solids.Field) -> Result<water.Solver, water.WaterError> {
  var cfg = water.Config.new(tank.grid(), 1200, 16384)
  cfg.seed = 17
  cfg.inlet = .Some(water.Inlet.new({ -0.035, 0.08, 0 }, { 0.42, -0.55, 0 }, { 0, 0, 1 }, 0.024, 0.015, 0.7))
  var solver = try water.Solver.open(heap, library, cfg)
  try solver.walls(tank)
  return .Ok(solver)
}
```

Use the [example grid and tank](example/tank.silk) with `tilted`. `Inlet.new(position, velocity, across, width, depth, dye)` takes the opening centre, velocity in m/s, a perpendicular width direction, full width and depth in metres, and a concentration from 0 to 1. The depth axis is normalized `across × velocity`. Set `jet.followBed = true` before assigning the inlet to treat its position as a search origin instead: each column travels opposite the depth axis in quarter-cell increments until within half a cell of the bed or 20 cells have been traversed. If no bed is found, the last position is used. Heights are added along the positive depth axis.

- `cfg.outlet = .Open` lets particles leave through any domain face. `.Closed` stops them at the inset. `.Disk(center, normal, radius)` keeps the faces closed and removes particles crossing a disk in the **positive** normal direction. Give centre and radius in metres. No return flow or suction is applied.
- `try solver.fill(low, high, dye)` seeds an axis-aligned box at rest once, before advancing an empty solver. Use bounds inside the inset. Each dimension is rounded down to a whole number of half-cell intervals (within `1e-5` interval of a boundary); centres start a quarter-cell above `low`. Initial particles count as supplied. To seed without a jet start with `Config.new`. Set gravity and tension to zero for a force-free rest fixture.
- `try solver.inlet(.Some(jet))` replaces the source and restarts its emission phase. `try solver.inlet(.None)` stops it. Invalid edits leave the previous source intact. For changing colour or aperture without changing the phase, use `try solver.stepWith(ticks, stripes)` instead of `step`:

```silk
fn stripes(slot: water.Slot) -> Option<f32> {
  if (slot.height > 0.012f) return .None
  return .Some(slot.lateral < 0 ? 1.0f : 0.25f)
}
```

The synchronous callback runs only for emitted layers. `slot.seconds` is the time **before** the tick, `lateral` is signed distance from the centre across the opening, `height` is distance from the bottom (both metres), and `column` and `row` are zero-based. `.None` masks a slot; `.Some(dye)` overrides the concentration. Keep it free of side effects: a discarded batch can be retried. No callback is retained. One layer has `ceil(2 * width / cell) × ceil(2 * depth / cell)` candidate slots spaced half a cell apart, emitted each half-cell of inlet travel. The opening is discretized, not a continuous flow-rate guarantee. Leave space for ±0.06 cell seed jitter. Capacity must fit the **whole** candidate layer, even when some slots are masked.

## Timing, limits and memory

| Setting | Default and limits |
| --- | --- |
| `Config.tank()` | Origin zero, 32³ cells of 1 cm, 240 Hz, capacity 65,536, seed 0. A 4 × 3 cm opening at (0.16, 0.25, 0.16) m points down at 0.6 m/s, width along X, dye 0.7. |
| Grid, capacity | 6 or more cells on every axis, valid `solids.Grid`, spacing `1e-7` to `1e4` m. At most 4,194,240 cells and separately 1 to 4,194,240 particle slots, subject to device limits. |
| `hz`, `seed` | Whole 1–1,000,000 ticks/s, `u32` reset seed. `step(n)` advances `n` ticks, not seconds. Use an integer multiple of the playback rate. |
| `gravity`, `adhesion` | `(0, −9.81, 0)` m/s², 0 m/s². Adhesion attracts water near solids. |
| `tension`, `viscosity` | 0.000072 m³/s² (surface tension divided by density), 0.000001 m²/s (kinematic). Both and adhesion are nonnegative. |
| `sound`, `friction` | Pressure speed 0.24 cells/tick in (0, 0.35]; wall damping 0.0045 per tick in [0, 0.5]. These are numerical controls, not SI material constants. Retune if changing rate or spacing. |

`cfg.preflight()` needs no GPU. With step `dt = 1 / hz` and spacing `h`, require `dt ≤ 1 s`, inlet `speed * dt / h ≤ 0.35`, `(|gravity| + adhesion) * dt² / h ≤ 0.08`, `tension * dt² / h³ ≤ 0.05` and `viscosity * dt / h² ≤ 0.05`. `maxStepSeconds` reports the tightest bound for a valid configuration. Increase `hz` on `Rate`. These are guards, not a guarantee: grid speeds are capped at `0.35 * h * hz` m/s. Allow headroom for free fall, pressure and impact; compare a faster-rate run if motion looks limited. The solver is weakly compressible. Do not keep forcing a full closed vessel.

For `N` cells and `P` slots, `gpuBytes = 80N + 180P + 8320`, `hostBytes = 20N + 20P + 64`, `largestBinding = max(20N, 80P)` in bytes. This is buffer payload, not driver allocation or process RSS. Add `20N` per independent CPU frame and `4N` while retaining a wall field. Halving spacing at fixed extent roughly octuples cells before any increase in tick rate or capacity.

Optional `var adapter = try water.inspectAdapter(heap, library)` returns a copy of the adapter limits without creating a device. `adapter.supports(cfg)` checks the config, `maxBufferBytes`, `maxStorageBytes`, `storageBindings` (at least eight), `maxWorkgroups` (one group per 64 cells or slots, rounded up) and `baselineCompute` (uniform, binding and 64-thread support). `Solver.open` repeats the checks before requesting a device and before allocating buffers. Support does not reserve memory. Each solver owns one dedicated device; use it sequentially on its creating thread. Buffers, bindings and pipelines are reused and released on scope exit, including partial construction failures.

## Inspect, recover and replay

`solver.counters()` reports completed `ticks`, `active`, cumulative `supplied` and `removed` particles. `dyeIn`, `dyeOut`, `dyeActive` are particle equivalents, quantized to 1/1,048,576 per particle. Multiply either set by `h³ / 8` for m³. Every completed batch checks the water and dye balance. The CPU frame stores unclamped fill relative to eight particles per cell, dye concentration and actual mass-weighted velocity in m/s. Empty cells have zero dye and velocity. Compare `sum(fill * dye) * h³`, **not** the sum of concentrations. Interpolation spreads particles over neighbouring cells, so a wall can have a thin fringe of nonzero fill.

Match `.Err(reason)` and use `reason.message()` for recovery. There is no CPU fallback.

| Error | Recovery |
| --- | --- |
| `Grid`, `Capacity`, `Rate`, `Material`, `Inlet`, `Dye`, `Outlet` | Correct the descriptor or callback. `GridMismatch` requires an exact frame/field match. Set `walls` and `fill` on a fresh or reset solver. |
| `Overflow`, `Clock` | No unreported truncation. `step` commits batches of up to 32 ticks. Read `counters().ticks` before retrying; previous batches remain valid even if a later callback fails. Stop the inlet and finish the remaining ticks, or reopen with a larger capacity. Reset before exceeding `u32` ticks. |
| `Spawn`, `Numeric` | Invalid injection, nonfinite arithmetic, accumulator overflow or inconsistent transfer. The failed batch cannot be rolled back; counters describe the last good batch. Subsequent operations report `ResetRequired`. Reset, fix the cause and replay from the start. |
| `Allocation`, `Unsupported`, `Gpu(reason)` | Check the allocator, explicit library path and adapter limits. Reduce grid or capacity. After a device failure discard the solver and reopen; reset cannot restore a lost device. |

`try solver.reset(seed)` clears logical water, time, counters and emission phase, retains walls and the **current** inlet, and reuses all buffers. Reapply initial fill and any source edits. The low 32 bits of seed plus emitted slot index drive jitter. A seed is not a cross-GPU bit-equality promise.

For [typed recording](../liquid/REPLAY.md), build `liquid.Take.new(cfg.grid, 0, 13, 24, cfg.hz, solver.revision(1))` after uploading walls; set `spec.solver = water.VERSION`, `spec.seed = cfg.seed` and any preroll ticks. The revision fingerprints the current config and sampled walls. Replace `1` with your own nonzero revision covering initial fill, profiles and the timing of edits; zero remains invalid. Lighting does not change it. Record frames, not solver checkpoints. Reopen with `liquid.LiquidClip` on a CPU-only machine. No legacy two-channel data is interpreted as velocity. Convert other coordinate systems, times and distances explicitly before importing walls or sources. This package does not implement multiphase flow, moving walls, wet cloth or optical rendering.

## Verify

From `liquid_gpu`, with the absolute `SILK_DAWN` path set as above:

```sh
silk test -O3 --backend=direct --cfg allocChecks -- --no-cache
silk test -O3 --backend=llvm --cfg allocChecks -- --no-cache
LIQUID_GPU_BENCH=1 .silk-cache/out/liquid_gpu --no-cache
env -u SILK_DAWN silk test --backend=direct -- --no-cache
```

The last command runs CPU checks and explicitly skips device cases. A supplied but invalid path fails the device suite. The benchmark reports setup, 240 ticks and one snapshot separately for two device lifetimes and three resets each. `allocChecks` enables native handle accounting in the injected loss test.

On Apple M1 Max / Metal, Silk `11966-ba5700315b13`, the tiny solver used 14,426,240 GPU buffer bytes and 1,966,144 host buffer bytes, plus a 655,360-byte CPU frame. The measured allocator peak including that frame was 2,622,568 bytes, zero live after drop. Each one-second run had 5,760 active particles and no exits. Across six runs per backend under concurrent GPU load, setup took 27–31 ms, 240 ticks took 113–396 ms and snapshot readback took 1–13 ms. These ranges are observations, not real-time guarantees. See the [example](example/README.md) for recording and rendering measurements.

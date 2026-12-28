# Drops from a fixed attachment

Grow a pendant drop at a horizontal circular pin, inspect the narrowing neck, and get a timed release with mass and downward velocity. Feed kilograms directly or collect one part of a [wetness](../wetness/README.md) outlet. The CPU solver needs no renderer, graphics device, files, allocator or global setup.

## First release

From `drops`, try either check. The [spout](spout/README.md) changes feed and contact size; the [hem](hem/README.md) routes runoff from a draining swatch. Both examples also offer optional stills and slow-motion sequences.

```sh
(cd spout && silk run --backend=direct -O3 -- check)
(cd hem && silk run --backend=direct -O3 -- check)
```

For a sibling package add `drops = { path = "../drops" }` under `[dependencies]`. This helper starts dry at **1 mm radius** and adds 40 mg/s for up to two seconds. `step` takes **seconds and kilograms for the whole interval**, not a rate: 40e−6 kg/s × 0.001 s = 40e−9 kg.

```silk
import drops as d

fn firstRelease() -> Result<Option<d.Event>, d.DropError> {
  var tap = try d.Attachment.new(d.Config.water(0.001))
  for (var index = 0; index < 2000; index++) {
    var tick = try tap.step(0.001, 40e-9)
    if let .Some(event) = tick.event { return .Ok(.Some(event)) }
  }
  return .Ok(.None)
}
```

Expect a first release near **0.953 s**. With just 3 mg/s for one second the water stays attached. No event is a valid result. Keep calling `step` to refill the remnant or pass zero kg to advance without supply. To start partially charged, edit `var cfg = d.Config.water(0.001)` before `new`, for example `cfg.initial = cfg.hemisphere() / 2`. `tap.reset()` restores the configured charge, time zero, empty release history and no selected feed mode.

## Feed an edge instead

Add `wetness = { path = "../wetness" }` as a direct dependency and `import wetness as wet` alongside the drops import. Construct a fresh attachment and a fresh film. After **each** successful `film.step`, including zero-runoff intervals, call this helper before advancing the film again:

```silk
fn fromHem(tap: &mut d.Attachment, film: &wet.Film) -> Result<d.Step, d.DropError> {
  return tap.feed(film, .LowV, 14, 18)
}
```

This sums bins 14 through 17 of the low V edge, increasing U. With 32 columns at 0.5 mm pitch, that is the middle 2 mm. Use a nonempty half-open range `[first,end)` within the strip. Low/high U edges index along V. The selected mass arrives uniformly over the film interval. `tick.added` is the accepted kg; **bypass** is `film.lastStep().runoff - tick.added` across all edges. Keep bypass separately. The joint balance is `initial + film supply = film retained + bypass to date + attached + emitted`.

`feed` borrows the film, not its storage beyond the call. It checks the next consecutive step ID starting at 1 and exact start time, not the identity of the source. Keep the same pair together. Disjoint outlets are the caller's responsibility if feeding multiple pins. Never mix `step` and `feed` on one run. A duplicate or gap gives `.Sequence`, even after an interval with zero runoff. A bad bin range gives `.Outlet`: correct it and retry the **same** interval. A missed interval cannot be reconstructed from cumulative runoff; reset both and replay. See [the working feed](hem/feed.silk).

## Events and shutter samples

- `step` and `feed` return `Result<Step, DropError>`. `Step` has `id` (u64), absolute `start` and `end`, `added`, `substeps` (u32) and `event: Option<Event>`. Handle that event once when advancing. `tap.lastStep()` is a readback, not another notification.
- Each `Event` has a sequential `id` starting at 1, absolute `time` (s), `mass` (kg), centre `depth` (m), `velocity` (m/s) and `gravity` (m/s²). Depth and velocity are **positive down from the fixed pin**. Save events yourself to follow older releases. For `t >= event.time`, `event.depthAt(t)` gives the ballistic centre at absolute seconds `t`.
- `try tap.sample(tick.start + 0.375 * (tick.end - tick.start))` returns a `Pose`, without advancing, feeding or emitting. Use absolute times in the last successful **closed** interval, or just zero before any step. Sample in any order, including fractional shutter phases. At exactly `event.time` the shape is **post-split**. For earlier frames, replay from reset with the same input intervals.
- `pose.attached` and `pose.falling` are `Profile` values: `mass` plus 57 rings (`depth`, `radius`, metres). Zero mass means absent. Only the **latest** released drop is shown; the previous one is replaced at the next pinch. Both use the same pin-space origin. `profile.radiusAt(depth)` interpolates linearly between rings, zero outside. `pose.radiusAt(depth)` takes the outer radius of the pair. For a Y-up lathe, `var points = profile.lathe()` gives 57 `gfx_math.Vec2` points `(radius, −depth)` in metres, bottom first, converted to f32. Skip empty profiles.
- `tap.ledger()` reports `initial`, `supplied`, `attached`, `emitted` (kg), `time` (s), `steps` and `events` (u64). Compare `initial + supplied` to `attached + emitted`; `emitted` counts **all** releases. Don't add falling mass again. IDs restart after a reset.

## Controls and recovery

Edit a `Config.water(radius)` value before construction. All physical fields are f64. `Attachment.new` checks these limits together; changing one number can make the combination invalid.

| Field | Default | Accepted range |
| --- | ---: | --- |
| `radius` | caller | 0.0005–0.002 m |
| `density` | 1000 | 500–2000 kg/m³ |
| `tension` | 0.072 | 0.01–0.2 N/m |
| `gravity` | 9.81 | 1–20 m/s², Bond number ρgr²/σ in 0.03–0.7 |
| `damping` | 45 | s⁻¹, damping × √(ρr³/σ) in 0.04–0.6 |
| `initial` | 0 | 0 to `cfg.hemisphere()` = 2πρr³/3 kg |
| `hz` | 24000 | 12000–96000 minimum internal ticks/s |

Use **1 ms** input steps to start. Each step takes at most 128 equal substeps, each at most `min(1/hz, 0.012 √(ρr³/σ))` s apart from clock roundoff. Construction reserves enough resolution for 1 ms. The input clock must advance by at least 1 ns and stay within 3600 s. Use a finite nonnegative mass at a rate no greater than `cfg.maxFlow()` = √(ρr³σ) kg/s. This bound excludes high-speed jets; it does not guarantee that every waveform will stay in the model's domain.

**Errors leave the previous interval, its samples and all totals intact.** Use `issue.message()` for guidance. Reject a bad `.Time` or `.Mass` and retry with corrected inputs. `.StepLimit` means too many substeps or more than one split in an interval. Shorten it, dividing the dose in proportion; don't reapply the full dose to each piece. `.Sample` means the time is outside the available interval. `.Numeric` rejects invalid shape evolution or mass imbalance; try smaller input intervals and check the feed. If necessary construct a new attachment at a higher `hz` and replay from the beginning. For a film-driven run, changing the film timestep requires replay of both systems; never skip or resubmit a consumed interval.

## What the model resolves

The pin is horizontal and fixed in space. A shallow spherical cap fills to about a hemisphere. Above that charge, normal motion responds to hydrostatic head, surface curvature and damping with an effective inertia length of 1.5 radii. A pressure correction preserves the previous volume rate; changes in influx are distributed in proportion to depth, zero at the pin. The solver resamples along the surface and projects the frustum volume back to the target mass. A resolved interior neck narrower than 9% of the pin radius triggers separation at a tick boundary. Integrating the two lobes assigns the masses. The severed tips meet at that instant; the remnant relaxes toward a cap as it refills.

The release uses the downward tip speed as a proxy for centre velocity. The free shape translates ballistically without changing in its centre frame. Fractional samples replay the same internal grid on a copy, blend towards the **unsplit** next shape and correct the volume, using a partial cap from empty. This is a reduced axisymmetric model, not a full fluid solve or a calibrated dispensing law. It omits air drag, oscillation in flight, satellites, collisions, return flow, contact-line motion and reaction forces on the support. A viewer should remove older events when they leave its domain.

## Verification and cost

```sh
silk test --backend=direct -O3 -- --no-cache
DROPS_BENCH=1 .silk-cache/out/drops --no-cache
```

Repeat with `--backend=llvm`. The benchmark includes 2,000 manual 1 ms steps at 40 mg/s and one fractional sample per step. On Apple M1 Max, Silk 11966, this took about 60 ms direct and 52 ms LLVM. The attachment used 5,040 bytes inline and a pose 1,840 bytes; the solver allocates no heap memory. Sampling can replay up to one interval of work, not the whole history. The independent checks compare 24/48 kHz, verify both sides of pinch, integrate the ring volumes and test mass balance to 1e−8 relative. Timing and stack layout are platform dependent.

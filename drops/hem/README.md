# Catch a drop at a wet hem

Water runs down a stationary 16 × 12 mm piece of linen. Only the middle 2 mm of its lower edge feeds the drop. The rest drains past it. The example measures when the first drop breaks away, then replays the same flow to photograph the neck and the falling drop.

## Check the transfer without a GPU

From `drops/hem` run:

```sh
silk run -O3 -- check
```

At 60 mg/s, expect the first release near **1.029 s**, about **37.85 mg** moving down at **0.071 m/s**. Over three seconds, 180 mg went in. About 17.98 mg stayed on the cloth, 26.59 mg bypassed the attachment, 21.87 mg stayed attached and 113.56 mg left in three drops. The 1 mg/s control should release nothing in three seconds.

[The check](check.silk) sums the actual cell masses, unselected outlet increments and individual events. It requires balance within `1e-8` of the supplied mass, independently checks each selected increment, and compares the first event before and after reset. It also exercises a bad strip, a duplicate release interval and out-of-order shutter reads. No pictures or device library are needed.

## Feed a section of the edge

Use the [wetness](../../wetness/README.md) and [drops](../README.md) packages. Construct a film with `w.Config.fabric(32, 24, 0.0005)` and set `cfg.angle = 1.5707963267948966` **before** `w.Film.new(heap, cfg)` so the fast direction runs up and down. Start dry with `d.Attachment.new(d.Config.water(0.001))`. The contact radius is in metres. Both constructors return results.

This helper advances one millisecond. It converts the two packages' distinct errors to messages for a small application. If you need to branch on an error, keep the typed results as in [check.silk](check.silk).

```silk
import drops as d
import wetness as w

fn interval(film: &mut w.Film, tap: &mut d.Attachment) -> Result<d.Step, str<'static>> {
  if let .Err(issue) = film.deposit({ 0.008, 0.004 }, 0.001, 60e-9) { return .Err(issue.message()) }
  if let .Err(issue) = film.step(0.001) { return .Err(issue.message()) }
  return match tap.feed(film, .LowV, 14, 18) {
    .Ok(tick) => .Ok(tick),
    .Err(issue) => .Err(issue.message()),
  }
}
```

- U is world +X, V is +Y. Gravity points down towards `.LowV`. The 1 mm radius footprint sits 4 mm above the hem. Each deposit is `60e-9` kg (60 µg), already integrated over one millisecond.
- `[14, 18)` selects columns 14–17, from 7 to 9 mm. `tick.added` is the actual kg leaving those cells during that step, not the deposited kg or a wetness colour. All other edges have zero flow here. No throttle, rescaling or accumulation of old strips is needed.
- Feed **every** step, including zero-flow intervals, before advancing the film again. The film owns its storage through the caller's allocator; its outlet slice is a view, not a history. The attachment keeps its own state. Copy `tick.event` when present; only the latest falling profile is shown, while `tap.ledger().emitted` counts all releases.
- To reproduce `.Outlet`, replace `18` with `33`. After that error, call **only** `tap.feed(film, .LowV, 14, 18)` on the unchanged interval. Repeating the helper would deposit twice and skip a strip. Reusing an accepted step returns `.Sequence`. If you missed a strip, reset both objects and replay all inputs. On a failed film step, retry the step without repeating its deposit.

Try changing `RATE` in [feed.silk](feed.silk) to `48e-6` kg/s. The first release moves to about 1.217 s, with two drops in three seconds. At very low rates the render reports no release within three seconds. Restore `60e-6` for the reference check. Keep the same film and attachment paired until reset.

## Photograph the split

Use a [prepared Dawn library](../../gpu/README.md); substitute your build's path. From `drops/hem`:

```sh
out=$(mktemp -d)
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
silk run -O3 -- still "$dawn" "$out/neck.png"
silk run -O3 -- motion "$dawn" "$out/hem-"
```

Use a new output directory per job. The example checks all requested names before rendering, but does not reserve them. Create missing parent directories and retry a partial export with a fresh prefix. If opening the renderer fails, check the explicit library path and local GPU support.

The still is 960 × 540, centred 0.5 ms before separation with a 0.5 ms shutter. Play `hem-00.png` through `hem-23.png` at 24 fps for **8× slow motion**, not real time. Frame 15 is centred on the measured release. Frame centres run from −78.125 to +41.667 ms relative to it, spaced by `1 / (24 × 8)` seconds, with a half-frame shutter. Watch the thin neck in frame 14, a split during frame 15 and a clear gap by frame 18.

[The renderer](pictures.silk) resets both objects after finding the event. It advances only to the interval containing each requested time. Four evenly spaced shutter midpoints use `tap.sample(stamp)` with absolute seconds in the last successful interval. The event time itself is post-split. These reads do not advance physics or consume another outlet. The cloth colour uses wetness at that interval's end, so it is quantized to 1 ms. The still takes two spatial samples per pose and the sequence takes one. Average the four linear captures first, then apply `Develop.filmic()` once for sRGB PNG.

`profile.lathe()` orders the 57 rings bottom first, converting positive downward depth into negative world Y. The generated fabric, stitches and backdrop are stationary. Colour is illustrative; the water uses a fixed 2.8 mm optical slab, not a traced path through the curved drop. The solver models one axisymmetric contact. It estimates release speed from the tip, then carries the separated shape along a ballistic trajectory without free oscillations. There is no dye chemistry, off-axis flow, moving cloth, splash, returned liquid or force feedback.

To benchmark, run `silk build --backend=direct -O3` and substitute `/usr/bin/time -l .silk-cache/out/hem` for `silk run -O3 --`. Repeat with `--backend=llvm` and new output paths. On an M1 Max with Metal and Silk 11966, direct/LLVM took 0.38/0.31 s for the CPU check, 1.27/0.99 s for the still and 4.82/4.88 s for 24 frames, excluding compilation. The sequence used 4,779,653 bytes. Peak RSS stayed under 2 MiB for checks and 173 MiB for renders; the macOS peak memory footprint including graphics was larger, about 902 MiB.

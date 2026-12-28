# Cloth takes

Record a fixed grid of world-space cloth positions, then scrub it without stepping the solver or opening a graphics device. A take carries the original sheet dimensions, not a mesh upload format. It is **not a solver checkpoint**: restart the simulation to change the motion.

## First take

Add `cloth_bake`, `physics` and `gfx_math` as path dependencies pointing to the corresponding sibling packages. For a complete runnable consumer see [the sliding curtain](../physics/cloth_examples/README.md). This smaller example records the initial pose and one second of movement. It uses the caller's allocator and a path in an existing directory.

```silk
import cloth_bake as b
import gfx_math { Transform, Vec3 }
import physics as p
import std.collections.vec { Vec }
import std.mem { AllocRef }

fn record(heap: AllocRef, path: str) -> Result<bool, b.BakeError> {
  var world = p.World.new(heap)
  var scarf = p.Soft.cloth(heap, Transform.identity(), 1.6, 0.45, 24, 8)
  if (scarf.failed() || !scarf.pinCorners(.Top)) return .Err(.InvalidSheet)
  scarf.wind = Vec3.new(0.4, 0, 1)
  var spec = b.Take.new(0, 25, 24, 96, 1)
  var bake = try b.ClothBake.create(heap, path, spec)
  for (var frame = spec.first; frame < spec.end; frame++) {
    if (frame != spec.first) {
      for (var tick = 0; tick < 4; tick++) scarf.step(&mut world, 1.0f / 96.0f)
    }
    if (world.failed()) return .Err(.OutOfMemory)
    try bake.record(frame, &scarf)
  }
  return bake.finish()
}
```

In another process, use the **same expected inputs** for checked reuse. `inspect(heap, path)` instead opens a file without checking the caller's expectations. Both return a `ClothClip` from which `take()`, `count()` and `try dimensions(index)` read metadata without fetching a frame.

```silk
fn read(heap: AllocRef, path: str) -> Result<bool, b.BakeError> {
  var clip = try b.ClothClip.open(heap, path, b.Take.new(0, 25, 24, 96, 1))
  var pose = try clip.pose(heap)
  try clip.sampleInto(0.52, &mut pose)
  var sheet = try pose.sheet(0)
  return .Ok(sheet.grid().count() == sheet.positions.len)
}
```

`sheet` is the same `physics.SheetView` as `scarf.sheet()`. The renderer can copy it with `g.Geometry.sheet(heap, sheet.positions, sheet.columns, sheet.rows, sheet.width, sheet.height, 2)` and pass the geometry to `scene.updateMesh`. The clip does not depend on `gfx3d`.

For **memory-only preview**, replace `create(heap, path, spec)` with `memory(heap, spec)` and `finish()` with `var clip = try bake.clip()`. This moves the completed samples into the clip. No file is opened. `finish` and `clip` are mutually exclusive.

## Timing and identity

| Field | Meaning and limits |
| --- | --- |
| `Take.new(first, end, fps, hz, revision)` | Signed absolute frame numbers in `[-100000000, 100000000]`, nonempty half-open range `[first, end)`, at most 1,000,000 visible frames. |
| `fps`, `hz` | Positive integer stored frames/s and fixed solver steps/s. `hz` must be a multiple of `fps`, at most 1,000,000. No rescheduling, stepping or implicit preroll. |
| `origin` | Seconds at frame zero (`f64`, default 0, magnitude ≤ 1e9); `spec.time(frame)` is `origin + frame / fps`. |
| `preroll` | Caller-run solver ticks before the first visible frame, default 0. Include any leading filter samples from this interval. |
| `revision` | Required nonzero `u64` digest or explicitly maintained revision of the simulation and animation inputs. |
| `solver`, `seed` | Nonzero solver revision (default 1) and deterministic seed (default 0), both `u64`. Caller supplies and applies them. |
| `smooth` | Default false. True requests the centered nine-tap playback filter and four extra recorded frames at each end. |

Change `revision` when changing wind, placement, topology, sheet order, mass, pins, damping, colliders or animation code. Use a digest of a stable description of those inputs or increment an explicit revision on every edit. Update `solver` for solver changes. The recorder cannot infer changes to callbacks or detect swaps of equal-sized sheets. Camera, lighting and tint do not affect positions. Checked open compares **every** `Take` field, including the filter, and reports `Stale` on mismatch. `inspect` is for browsing, not a cache-hit test. `spec.validate()` checks ranges before starting a job.

## Multiple sheets, preroll and filtering

Use `recordAll(frame, sheets.asSlice())` with a `Vec<p.Soft>` in stable order. Each sheet can have different cell counts and dimensions. The job below starts at −2 s, advances to −4/24 s for its first captured pose and records through frame 123. Set wind and animate pins in the caller's tick loop before `stepAll`.

```silk
fn group(heap: AllocRef, path: str, sheets: &mut Vec<p.Soft>, world: &mut p.World) -> Result<bool, b.BakeError> {
  var spec = b.Take.new(0, 120, 24, 96, 12)
  spec.preroll = 192
  spec.smooth = true
  var bake = try b.ClothBake.create(heap, path, spec)
  try bake.prepareAll(sheets.asSlice())
  var tick = -@cast<i32>(spec.preroll)
  for (var frame = spec.start(); frame < spec.stop(); frame++) {
    while (tick < frame * 4) {
      p.Soft.stepAll(sheets.asMutSlice(), world, 1.0f / 96.0f)
      if (world.failed()) return .Err(.OutOfMemory)
      tick++
    }
    try bake.recordAll(frame, sheets.asSlice())
  }
  return bake.finish()
}
```

`prepare(&scarf)` or `prepareAll(sheets.asSlice())` optionally fixes the layout and reserves buffers **once**, before a costly preroll. Otherwise the first recording does this. `nextFrame()` gives the next required absolute frame. Progress is `(nextFrame() - spec.start()) / (spec.stop() - spec.start())` with floating-point division. Call `cancel()` between samples or simply drop the recorder to abandon a job. No partial take is published.

| Read into a reusable `ClothPose` | Behavior |
| --- | --- |
| `rawInto(frame, &mut pose)` | Exact stored `f32` positions in `[spec.start(), spec.stop())`, including padding. |
| `frameInto(frame, &mut pose)` | Visible `[first, end)` only. Exact stored positions by default. With smoothing, sum the nine adjacent raw frames with weights `[1,8,28,56,70,56,28,8,1]/256`. A point pinned at the center retains its exact center position, including moving pins. |
| `sampleInto(seconds, &mut pose)` | At `spec.time(frame)` gives the same result as `frameInto`. Between frames linearly interpolates the two resolved poses, including pin tracks. Rejects times **outside** `[time(first), time(end - 1)]`: there is no right neighbor past the last sample. |
| `clampInto(seconds, &mut pose)` | Same interpolation, with finite out-of-range times held at the nearest endpoint. NaN and infinity always fail. |

Filtering never writes to physics. A failed read leaves the previous pose unchanged. `pose.sheet(index)` is zero-based and requires a successful sample first. Its positions are borrowed until the pose's next mutation or drop. The pose owns its buffers and copied dimensions; it may outlive its clip and can be reused with matching grids and filter mode. Recording borrows `Soft` only for the duration of a call. The recorder copies the path and `Take`; clips own an open file descriptor or the in-memory samples. Keep each allocator alive until its values drop. Do not change the working directory during relative-path writes.

## Storage, costs and recovery

Version 1 supports little-endian 64-bit macOS and Linux hosts. World positions are XYZ `f32` metres, right-handed, +Y up and −Z forward, ordered by sheet then top-to-bottom row and left-to-right column. Width and height are the original dimensions in metres. Columns and rows count **cells**; each positive grid contains `(columns + 1) * (rows + 1)` points. Maximum 1,024 sheets and 1,048,576 total points. Use intact, non-tearing `Soft.cloth` sheets only, never arbitrary meshes or edited topology. No velocities, links, materials or solver state are saved. Re-record old headerless dumps; there is no implicit import.

Keep `tearAt` at zero throughout the solve. After even one step with tearing enabled, `sheet()` stays empty and capture reports `InvalidSheet` even if `tearAt` is reset. Cancel that recording, create a fresh `Soft.cloth`, reapply the setup without tearing, and restart the solve. Do not repair a take by changing solver arrays.

For `P` points, `S` sheets, `N = stop() - start()` and `M = ceil(P/8)` if smoothed, otherwise 0:

- Disk bytes: `96 + 20*S + N*(8 + 12*P + M)`. The versioned header includes the input interval and layout. Arithmetic offsets index fixed-size frames. Checksums detect accidental damage, not malicious alteration.
- Disk recorder scratch: `12*P + M` bytes plus grids and paths. In-memory recording additionally reserves `N*(12*P + M)` bytes (512 MiB maximum).
- A pose uses `36*P` bytes, or `48*P + 2*M` when smoothed, plus grid metadata. Sampling allocates nothing. Each exact read visits one frame, or nine when filtered; fractional reads visit at most twice that. Reads verify only the frames used, not the entire clip at open.
- `finish()` syncs and closes a uniquely created sibling file, then atomically renames it over the destination. No destination is truncated in place. Concurrent successful writers are last-rename-wins. Existing readers retain the prior file. A killed writer can leave an unpublished `.partial.*` sibling; delete only after confirming no writer owns it. This is interruption safety, not a guarantee against power loss or a network filesystem lacking atomic rename.

Report the application path, `nextFrame()` or requested time, and `problem.message()` from `BakeError`. Opening never launches a simulation.

| Failure | Recovery |
| --- | --- |
| `Missing`, `Stale`, `Incompatible`, `Corrupt` | Check the path and requested inputs. Restore a compatible backup or explicitly rebuild from the initial state. |
| `Incomplete` | Supply missing frames (including padding) and retry `finish`, sample before reading a pose, or rebuild a truncated file. |
| `InvalidRange`, `InvalidRate`, `InvalidRevision`, `InvalidPath` | Correct the named field before creating or opening. |
| `Order`, `InvalidSheet`, `NonFinite` | Correct the next frame or restore healthy sheets matching the prepared layout. A failed capture does not advance `nextFrame()`. Restart the solve if its state is unreliable. |
| `Range`, `WrongPose` | Use a visible time, explicitly clamp, check `count()`, or allocate a matching pose. |
| `Limit`, `OutOfMemory` | Use a disk take rather than a long preview, reduce resolution or duration, or retry with a larger allocator. |
| `Io`, `Closed`, `WrongMode` | Check parent directory, permissions and space. Restart after write failure or cancellation; finalize in the correct mode. |

## Verify

From `cloth_bake/` run `silk test --backend=direct` and `silk test --backend=llvm`. Verified on macOS arm64 with Silk `11966-ba5700315b13`; newer compiler builds may reject the existing physics sources or task entry point. The tests generate their own scratch inputs. They cover reordered and fractional reads, both padded endpoints, moving and released pins, mismatched sheets, stale metadata, interrupted writes and damaged frames.

For a consumer benchmark, time the separate `bake` and `check` commands in the [curtain example](../physics/cloth_examples/README.md) with `/usr/bin/time -l` on macOS or `/usr/bin/time -v` on Linux. Record compiler, backend, grid size, duration, file bytes and peak RSS. Compare repeated runs after building; do not include compilation in playback timing.

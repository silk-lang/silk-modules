# Replay liquid without a solver

A `LiquidClip` supplies [CPU frames](README.md) at absolute indices or times. It stores fill, dye concentration and velocity, not particles or solver state. You can change a camera, light, material or preview threshold without running the simulation again. You cannot resume a solve from a clip.

## Keep two snapshots in memory

Start with two `Frame` values on the same grid. The caller supplies a nonzero revision for the inputs. This example records frames 0 and 1 at 24 fps from a 96 Hz source and returns the halfway sample.

```silk
import liquid { Frame, Take, LiquidBake, LiquidClip, BakeError }
import std.mem { AllocRef }

fn halfway(heap: AllocRef, first: &Frame, second: &Frame, revision: u64) -> Result<Frame, BakeError> {
  var spec = Take.new(first.grid(), 0, 2, 24, 96, revision)
  var bake = try LiquidBake.memory(heap, spec)
  try bake.record(0, first)
  try bake.record(1, second)
  var clip = try bake.clip()
  var output = try clip.frame(heap)
  try clip.sampleInto(0.5 / 24.0, &mut output)
  return .Ok(output)
}
```

`record` copies the snapshot before returning, so one live frame can be refilled repeatedly. `clip()` transfers ownership of the complete recording without copying it. The returned frame owns its storage and outlives the clip. Keep the corresponding allocators alive at stable addresses until their values drop.

## Write once, seek from another process

With the same imports, record two frames to a path in an existing directory. A successful `finish()` **replaces** any previous take there. Keep the working directory fixed while recording to a relative path.

```silk
fn savePair(heap: AllocRef, path: str, first: &Frame, second: &Frame, revision: u64) -> Result<bool, BakeError> {
  var spec = Take.new(first.grid(), 0, 2, 24, 96, revision)
  var bake = try LiquidBake.create(heap, path, spec)
  try bake.record(0, first)
  try bake.record(1, second)
  return bake.finish()
}

fn readAt(heap: AllocRef, path: str, seconds: f64) -> Result<Frame, BakeError> {
  var clip = try LiquidClip.inspect(heap, path)
  var output = try clip.frame(heap)
  try clip.sampleInto(seconds, &mut output)
  return .Ok(output)
}
```

`inspect` checks the header and total length, not your expectations or every sample. Use `clip.take()` for metadata. To reuse a particular solve, construct the expected `Take` from the current inputs and call `try LiquidClip.open(heap, path, spec)` instead. No open operation starts a simulation. The [tilted pour](../liquid_gpu/example/README.md) shows how to record a longer sequence, check the storage budget, reopen it on the CPU and relight it.

For many reads, keep a mutable clip and one output frame. `try clip.frame(heap)` allocates a vacuum frame on the recorded grid; it does not load the first sample. Any matching frame works. Use separate clips for parallel readers. A failed seek leaves the output unchanged. Slices from `frame.cells()` expire at the next frame mutation or drop.

## Timing and identity

- `Take.new(grid, first, end, fps, hz, revision)` copies a `solids.Grid`. Record each absolute `i32` index in `[first, end)` exactly once, in order. Include any neighboring samples needed by a shutter or split render in this interval. There is no implicit padding.
- `fps` and `hz` are positive `u32` rates. Advance exactly `hz / fps` ticks **between** records. `hz` must be divisible by `fps` and at most 1,000,000. The frame has no clock; the caller is responsible for advancing the source correctly. `spec.preroll` is the number of ticks before the first snapshot (`u32`, default 0).
- `spec.time(index)` is `spec.origin + index / fps` in `f64` seconds. `origin` is the time at index **zero**, default 0, finite within ±10⁹ seconds. Bounds: −100,000,000 ≤ `first` < `end` ≤ 100,000,000 and at most 1,000,000 samples.
- Set `spec.seed` (default 0) and `spec.solver` (nonzero, default 1) to the actual seed and solver revision. `revision` is a nonzero `u64` digest or caller-maintained revision for geometry, settings, initial fill, inlet/outlet, edit history and animation. For `liquid_gpu`, pass `solver.revision(sourceRevision)` after configuring walls, plus `spec.seed = config.seed` and `spec.solver = water.VERSION` with `import liquid_gpu as water`. Change `sourceRevision` for inputs the solver cannot see, including future callbacks. Do not include viewing choices.
- `try spec.validate()` checks limits before a solve. `try spec.bytes()` returns the exact file length. Checked open compares all metadata, including grid origin, spacing and counts. An unchanged revision cannot detect an unreported input edit.

`try clip.frameInto(index, &mut output)` copies an exact sample. `try clip.sampleInto(seconds, &mut output)` accepts the closed interval from `spec.time(first)` through `spec.time(end - 1)`. At those stored times it copies exactly. Between neighbors it linearly blends fill, `fill * dye` and `fill * velocity` in `f64`, then divides the latter two by mixed fill and stores `f32`. For example, halfway between fills 1 and 3 with dye 1 and 0, the concentration is 0.25, not 0.5. Zero fill produces vacuum. This constant-density blend conserves dye and momentum up to rounding; it does not advect fluid. `clampInto` explicitly holds endpoint samples outside the interval. All sampling rejects nonfinite times.

## Costs and file format

Let `N = nx * ny * nz`, `F = end - first` and `P = 20 * N` bytes. `P` is capped at 256 MiB. Each cell uses five contiguous `f32` values: nonnegative unclamped fill, concentration in `[0,1]`, and actual mass-weighted XYZ velocity in m/s. Vacuum has five zeros. The grid is right-handed, Y up, −Z forward, with a low-corner origin and cubic cell size in metres. Cell centers are half a cell in from the faces; X varies fastest, then Y, then Z. A two-channel or headerless input is not a take. Never infer missing velocity from changes in fill.

| Operation | Storage besides the caller's frame |
| --- | --- |
| Memory recording | `F * P`, reserved up front; maximum 512 MiB. Fractional playback adds one reusable `P` buffer. |
| Disk recording | `112 + F * (8 + P)` bytes on disk. Keep space for both old and new files during replacement. No additional volume in RAM. |
| Disk playback | No volume allocated by open. First exact read reserves `P`, first fractional read brings scratch to `2 * P`. Later seeks reuse it, independent of duration. |

Version 1 targets 64-bit little-endian macOS and Linux. A 112-byte header identifies format, channels, units, grid, timing, input identity, cell count and total length. Frame `i` starts at byte `112 + (i - first) * (8 + P)`. Each record has its absolute index, checksum and uncompressed cells. Opening is constant time; each seek reads one or two volumes, validates them, then replaces the output. Header and frame checksums detect accidental damage, not deliberate alterations. To verify the entire file, read every index with `frameInto`.

## Progress, interruption and recovery

`bake.next()` is the next required absolute index. Completed samples are `bake.next() - spec.first`. Between records, call `bake.cancel()` to abandon the job. Dropping an unfinished recorder also cancels it. Disk recording uses an exclusively created sibling file. `finish()` syncs and closes it before an atomic rename. Existing readers keep the old file; the last successful rename wins. A killed process can leave an unpublished `.partial.*` sibling. Remove it only after confirming no writer owns it. This does not guarantee recovery after power loss or on filesystems without atomic replacement.

`BakeError.message()` provides a diagnostic. Handle errors at the operation that returned them:

| Error | Action |
| --- | --- |
| `InvalidGrid`, `InvalidRange`, `InvalidRate`, `InvalidRevision`, `InvalidPath` | Correct the descriptor or path before retrying. |
| `Order`, `WrongGrid`, `Incomplete` during recording | Supply the correct frame at `next()` and complete the range. No skipped index is published. |
| `WrongMode`, `Closed` | Use `clip()` for memory or `finish()` for disk. Start a fresh recorder after completion or cancellation. |
| `Range`, `WrongGrid` during playback | Use a covered index or finite time and an output allocated on the clip's grid. |
| `Missing`, `Stale` | Locate the intended file or explicitly record from current inputs. |
| `Incomplete` while reading, `Corrupt`, `Incompatible` | Restore a complete compatible file or rebuild from source. Invalid lengths, tags, checksums and channels are not silently repaired. |
| `Io`, `Limit`, `OutOfMemory` | Check permissions, free space and budgets. Try disk instead of memory, a shorter take or a coarser grid. Start a new recorder after a write failure. |

## Verify

From `liquid/`, run `silk test --backend=direct -O3` and `silk test --backend=llvm -O3`. After each build, run `LIQUID_REPLAY_BENCH=1 /usr/bin/time -l .silk-cache/out/liquid` on macOS for the optional dense-volume test. The regular test uses a small grid. The larger one writes a temporary 242,928,160-byte file and cleans up on success.

On Apple M1 Max, Silk `11966-ba5700315b13`, the 241 × 75 × 112 fixture used 121,464,000 peak allocator bytes including output and released all of them. In one direct/LLVM run respectively, six records plus publication took 791/458 ms, a first exact seek 90/78 ms and four fractional seeks combined 665/611 ms. Whole-suite peak RSS was 124,092,416/123,797,504 bytes. These are local measurements, not disk throughput guarantees.

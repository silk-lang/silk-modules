# Export a still, a preview or a frame range

For a runnable project, start with [the desk timer](film_example/README.md).
From `silk-modules`, prepare Dawn once with `sh gpu/prepare.sh`. On macOS:

```sh
export SILK_DAWN="$PWD/build/gpu/libsilk_dawn.dylib"
cd gfx3d/film_example
out=$(mktemp -d)
silk run -O3 -- still "$out/cover-"
```

On Linux use `libsilk_dawn.so`. Open `cover-00006.png`. Leave its `.frame`
receipt alongside it. No video encoder, window or external images are required.

## One picture

With `gfx3d` in your dependencies, this `main.silk` writes `ball-00006.png`
in the working directory. The last index is **exclusive**. The prefix isn't a
filename; include a trailing slash if you want only numbers in a directory.

```silk
import gfx3d as g
import std.io
import std.mem { AllocRef, makeSystemAllocator }

fn main(argc: i32, argv: **u8) -> i32 {
  var system = makeSystemAllocator()
  var heap = AllocRef.from(&mut system)
  var scene = g.Scene.new(heap)
  scene.look(.Studio)
  scene.camera = g.Camera.at({ 0.0, 0.0, 4.0 })
  var ball = scene.add(g.sphere(0.6), g.gold()).node
  var timeline = g.Timeline.new(heap)
  timeline.move(ball).start(-1.0, 0.0, 0.0).to(1.0, 0.0, 0.0).lasts(1.0)
  var film: g.Film = { .width = 640, .height = 360, .fps = 24, .samples = 4 }
  var job = g.FrameRange.new("ball-", 6, 7)
  job.look = g.Develop.filmic()
  job.look.stops = 0.25
  job.shutter = .Sharp
  if let .Err(error) = g.saveFramesWith(heap, &mut scene, &mut timeline, film, job) {
    io.eprintln(error.message())
    return 1
  }
  return 0
}
```

For a preview, change the dimensions to 320 × 180 and use
`g.FrameRange.new("preview-", 0, 24)`. Keep fps, absolute indices, look and
seeds unchanged. Resolution and sample count affect detail; use full settings
to check an exact still. For an in-memory preview, [capture](EXPOSURE.md)
the same exposure and call [Develop.apply](DEVELOP.md) once with the same
absolute frame and seed.

## Pause and resume

Add this top-level function to the program:

```silk
fn stopAfterSix(frame: u32, skipped: bool) -> bool {
  return frame < 6
}
```

Replace the section from `var job` through the error branch with:

```silk
  var job = g.FrameRange.new("take-", 0, 24)
  job.look = g.Develop.filmic()
  job.look.stops = 0.25
  job.look.grain = 0.01
  job.seed = 42
  job.shake = { .metres = 0.002, .hz = 2.0, .seed = 17 }
  job.format = .Both
  job.revision = "ball-v1"
  job.progress = .Some(stopAfterSix)
  var report = match g.saveFramesWith(heap, &mut scene, &mut timeline, film, job) {
    .Ok(value) => value,
    .Err(error) => {
      io.eprintln(error.message())
      return 1
    },
  }
  if (report.cancelled) io.eprintln("paused")
```

Seven frames are complete, `report.next == 7`. For the next run, replace the
`job.progress` line with `job.policy = .Resume`. It verifies frames 0–6 and
renders 7–23. Repeat to check everything without opening a renderer. Return
`false` to stop **after** the reported frame (including a verified skip).
`written + skipped == next - first`; `cancelled` means frames remain.
The callback runs synchronously and cannot interrupt an exposure or preflight.

## Settings and time

| Setting | Default | Meaning and bounds |
| --- | --- | --- |
| `Film.width`, `height` | 1280, 720 | Zero selects the corresponding default. Each ≤4096 px, product ≤8,847,360 px; a device can refuse less. |
| `Film.fps` | 30 | Integer frames per second, 1–1000; zero uses the default. |
| `Film.samples` | 16 | 1–1024 moments per frame; zero uses the default. More samples cost more draws. |
| `Film.shutter` | 0.5 | Fraction of the following frame interval, (0, 1]; zero selects 0.5 (180°), **not** sharp. |
| `Film.begin`, `end` | 0 | Leave both zero. Only legacy `saveFrames` takes a seconds range. |
| `FrameRange.first`, `end` | required | Absolute integers `0 ≤ first < end ≤ 1000000`. Five digits minimum, so 99999 is followed by 100000. |
| `job.shutter` | `.Midpoint` | `.Sharp` freezes motion, `.Start` samples interval starts. |
| `job.look`, `seed` | `Develop.neutral()`, 0 | No tone mapping or grain by default; change the seed to vary display grain. |
| `job.shake` | off | Camera-local metres, Hz and a separate seed. Set lens and focus on `scene.camera`. |
| `job.format`, `policy` | `.Png`, `.New` | Other formats: `.Linear`, `.Both`. Other policies: `.Resume`, `.Overwrite`. |
| `job.revision`, `progress` | empty, `.None` | Supply a revision **before the first render** for a resumable take. |

For frame `k` and sample `i` of `n`, let `t = k / fps` seconds and
`d = shutter / fps`. The shutter opens at `t`, never before it:

- `.Sharp`: `t` for every sample. Lens sampling can still soften the image.
- `.Start`: `t + d * i / n`. This matches the legacy shutter convention.
- `.Midpoint`: `t + d * (i + 0.5) / n`, including `n = 1`. At 24 fps and
  180°, one sample is 1/96 s after frame start. This matches
  [motion_export](../motion_export/README.md) for multisampling. Use `.Start`
  for its one-sample convention. Don't send HDR to its display accumulator.

Put cuts at integer frame boundaries. Each exposure resets history and samples
only its own interval; there is no previous-frame preroll. The exporter rejects
indistinguishable shutter samples or rounding into the next frame at `f32`
precision. Reduce sample count or use a shorter timeline; don't renumber a
resumed shot. The timeline must reconstruct the pose at **any** seek. Use
absolute clips and inputs, not callbacks that increment state, advance a solver,
or leave earlier poses implicit. Keep assets and rendering inputs stable.

## Output, ownership and recovery

- `.Png` develops the scene-linear exposure once into opaque sRGB RGBA8.
  `.Linear` writes scene-linear RGB **before** the look, including values above
  one, as `PF` PFM, little-endian float32, bottom row first, no alpha. `.Both`
  uses one capture for both. Use a PFM reader, not `Image.decode`, for this file.
- The caller owns the allocator, scene, timeline and strings. The call borrows
  them, copies settings and releases its renderer and buffers on return. The
  scene remains at the last sampled pose, not necessarily the last index if
  skipping. Seek explicitly to restore a pose. Use an allocator that reclaims
  freed blocks for a long export. CPU storage is per frame plus one byte per
  requested index: linear RGBA takes 16 bytes/pixel, PFM 12 plus its header,
  and PNG adds display, encoding and optional lens scratch. GPU resources are
  separate. A full resume verifies all requested files before any new rendering,
  reading image bytes in 16 KiB chunks.
- `.New` refuses existing outputs. `.Resume` fills wholly absent frames and
  skips only matching, complete sets. The 56-byte `.frame` receipt checks the
  absolute index, format, film, shake, look, seeds, revision, lengths and file
  checksums. Range endpoints, prefix, policy and progress aren't part of the
  identity, so split ranges work. Checksums detect accidental damage, not
  deliberate tampering. **Change the revision** when the scene, camera, assets,
  timeline, renderer version or external inputs change: these cannot be inferred.
- Use one publisher per prefix in an existing, trusted, writable directory.
  Don't edit outputs during a run. Files are flushed and published individually
  from exclusive sibling temporaries. New files require hard-link support;
  `.Overwrite` explicitly replaces selected files by rename. The receipt goes
  last. There is no multi-file transaction or power-loss guarantee. An orphan
  `.partial.*` is not a completion marker. Use a different prefix when changing
  format: unrequested files are not removed. End prefixes with a separator
  like `-` so a trailing digit can't be mistaken for part of another take's
  frame number.
- On `.Err(error)`, inspect `error.frame` (absolute), `error.cause` (`g.Error`)
  and `error.message()` alongside your prefix. Fix invalid settings, directory
  permissions, available storage or `scene.problem()` before retrying. An
  incomplete, stale or damaged frame is never silently replaced. Back up the
  affected set, use `.Overwrite` only for `[error.frame, error.frame + 1)` with
  the intended settings, then `.Resume` the original range. For changed inputs,
  start a fresh prefix. Without an original revision, start a fresh take.

`saveFrames` remains available with its old seconds-based timing, relative
numbering, renderer history, display effects and replacement behavior. Its
filenames now expand past five digits rather than wrap. `saveFramesWith` opts
into isolated linear capture and an explicit display look, not the old display
effects. Moving an existing shot across can change its appearance.

## Reproduce the range check

With Dawn configured, in `gfx3d/` run these commands and repeat with
`--backend=llvm`. The second command times the compiled test alone on macOS.

```sh
silk test --backend=direct -O3 -- --no-cache --filter=export_tests
/usr/bin/time -l .silk-cache/out/unit --no-cache --filter='absolute dual'
```

This compares uninterrupted, cancelled, resumed and rewound PNG/PFM frames at
96 × 64, 24 fps, four samples, indices 99999–100001. It checks that a three-frame
set fits in 350 KiB. For a single export at that size, use the pause example
with those dimensions, `g.FrameRange.new("stats-", 99999, 100002)` and no
progress callback. On an M1 Max with Metal and Silk 11966 (`-O3`), one such
run took 0.61 s direct and 2.17 s LLVM, both under 141 MiB peak resident memory
and both writing 263,097 bytes including receipts. These are sample runs, not
speed guarantees. For a larger visual check use the timer's `render`, `pause`
and `resume` commands.

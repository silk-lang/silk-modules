# Capture scene light

Use `Renderer.capture` to inspect or process the light in a shot. For numbered files, cancellation and restart, use [frame export](FILM.md) instead. Both paths sample the scene before [developing the picture](DEVELOP.md).

With `import gfx3d as g` and `import std.mem { AllocRef }`, this function takes a sharp still. Pass an empty `g.Timeline.new(heap)` for a static scene.

```silk
fn still(heap: AllocRef, scene: &mut g.Scene, film: &mut g.Timeline) -> Result<g.Image, g.Error> {
  var renderer = try g.Renderer.open(heap, 320, 180, {})
  return renderer.capture(scene, film, { .time = 0.25, .samples = 4 })
}
```

The returned `Image` owns its storage in the renderer's allocator. The allocator must outlive the image; the renderer need not. `hdr` contains top-to-bottom, left-to-right **scene-linear sRGB** in RGBA `f32` groups, alpha 1. `pixels` is empty. An emissive highlight can be much brighter than 1. The source is the renderer's RGBA16Float color target, not an inversion of `Renderer.read()` or a reconstruction from a PNG.

## Expose a moving shot

Reuse a renderer across frames. This example opens the shutter for half of each 24 fps frame (180°), moves the camera at every sample and develops the result once. Lens length is in millimetres, aperture is an f-number and focus distance is in metres. A timeline may animate the field of view or focus.

```silk
fn frame(heap: AllocRef, renderer: &mut g.Renderer, scene: &mut g.Scene,
    film: &mut g.Timeline, index: u32) -> Result<g.Image, g.Error> {
  scene.camera = scene.camera.lens(50.0).depthOfField(2.8, 3.0)
  var shot: g.Exposure = {
    .time = @cast<f32>(index) / 24.0f, .samples = 8,
    .duration = 0.5f / 24.0f, .shutter = .Midpoint,
    .shake = { .metres = 0.003, .hz = 2.0, .seed = 42 },
  }
  var light = try renderer.capture(scene, film, shot)
  var look = g.Develop.filmic()
  look.grain = 0.01
  return look.apply(heap, &light, index, 17)
}
```

| `Exposure` field | Default | Meaning and limits |
| --- | --- | --- |
| `time` | 0 | Shutter start, 0–1,000,000 seconds, absolute timeline time. |
| `samples` | 0 → 1 | 1–1024 samples, including spatial antialiasing even when sharp. |
| `duration` | 0 | Seconds, 0–1; positive for a moving shutter. Ignored for `.Sharp`. |
| `shutter` | `.Sharp` | `.Sharp` samples at `time`; `.Start` adds `duration × i/n`; `.Midpoint` adds `duration × (i + 0.5)/n`. |
| `shake.metres` | 0 (off) | Maximum translation on each camera-local right and up axis, 0–100 m. No roll or zoom. |
| `shake.hz` | 0 → 2 | Smooth interpolation between seeded offsets at up to 1000 knots per second. |
| `shake.seed` | 0 | `u32`, independent of display grain. No evolving random state. |

Call `try shot.validate()` before using `shot.sampleTime(i)` for `0 <= i < shot.count()`. To sample shake independently, pass the original, unshaken camera to `shot.shake.at(camera, stamp)` at each stamp. This standalone helper returns the input camera unchanged for invalid shake settings or a nonfinite time or time outside 0–1,000,001 seconds (the extra second covers the last shutter). `capture` rejects invalid settings with an error instead.

`capture` applies shake after `Timeline.seek` and before lens sampling. The scene ends at the last sample, with the temporary shake and render-scale override removed even on a rendering error. The call borrows the scene and timeline exclusively. Use seekable animation, not callbacks that increment state on each visit.

The new frame exporter defaults to `.Midpoint`, even for **one** sample. To match `motion_export` choose `.Start` for one sample and `.Midpoint` for more. Legacy `saveFrames` and `exposeFrame` keep their start sampling. In `Film`, `shutter` is a fraction of a frame and 0 selects 180°; in `Exposure`, set `.Sharp` explicitly to stop motion.

## Cuts, costs and limits

- Each capture resets temporal history, jitter, shadow and bounce state. There is no previous-frame contribution or caller preroll. Global illumination adds 14 warm-up draws at the first sampled instant, excluded from the exposure. Reflections can use earlier samples **inside** the shutter. Do not let a shutter straddle a cut: keep duration within the intended frame and place cuts on frame boundaries.
- The GPU averages light in half precision. Below 24 samples, perspective depth of field is the renderer's screen-space approximation on the integrated color using the final depth. At 24 or more it samples the aperture. Orthographic cameras ignore aperture. A zero aperture disables lens blur.
- Display exposure (including animated or automatic exposure), grading, bloom, display grain, sharpening, the interactive motion streak, overlays and the pieces debug view are not in `hdr`. Choose the output look separately. The regular display path still runs; do not use `read()` as a substitute for developing `hdr`.
- A capture waits for the GPU. In addition to renderer resources, allow 16 bytes per pixel for the returned frame, plus one CPU staging copy and one GPU buffer each with `8 × width` bytes per row rounded up to 256 bytes. Drop frames after use to bound memory.
- `Error.Image` identifies invalid settings, scene problems, negative or nonfinite readback, or shutter samples that collapse or round to the end at `f32` precision. Check `scene.problem()`, lower light levels if the half-float range is exceeded, or move the time origin closer and reduce samples. Allocation errors and GPU errors propagate; reduce dimensions, check `renderer.message()` or reopen a lost device. No fallback to display color.

## Reproduce the checks

From `gfx3d`, with the native WebGPU library available, run `silk test --backend=direct -- --filter exposure --no-cache` and repeat with `--backend=llvm`. A 130 × 64 image exercises row padding. A bar moving at 64 px/s starts at x=33. At 1 fps with a 180° shutter, four start samples center at x=45 and four midpoints at x=49 (±1 px); a single midpoint also centers at x=49. The sharp red value is 4.0 and the four nonoverlapping positions peak at 1.0. Other tests cover precision beyond frame 99999, cut/reseek, shake, both lens paths and bounced light.

For a capture-only benchmark, use the setup in `examples/film.silk` through the camera animation. In a scratch copy replace its `saveFrames` loop with one 320 × 180 renderer, then capture frames 0 through 11 at `index / 3.0f`, six samples, `.Midpoint`, `duration = 0.5f / 3.0f`. Check each `hdr.len()` equals 230400 and release it before continuing. Build with `silk build --target film --backend=direct` or `--backend=llvm`; on macOS run `/usr/bin/time -l .silk-cache/out/film`. This includes renderer creation and readback but no development or disk output.

# Motion

Port of `lib/gfx/modules/math/src/timeline.silk` and `lib/gfx/modules/motion/src/flip.silk`. The timeline keeps caller-provided storage sorted by track and time. Sampling takes logarithmic time, insertion takes linear time and neither allocates. The caller chooses numeric track IDs. Replacing a key at the same timestamp works even if the buffer is full.

```silk
import motion { Timeline, Keyframe }

fn main() -> i32 {
  var keys: [2]Keyframe = {}
  var timeline = Timeline.make(keys[..])
  if (!timeline.put(1, 0, 0, .EaseInOut)) return 1
  if (!timeline.put(1, 2, 100, .Linear)) return 2
  return match timeline.sample(1, 1) { .Some(v) => v == 50 ? 0 : 3, .None => 4 }
}
```

Times are in seconds. The earlier key selects the segment curve. Evaluation clamps to the first and last values, and returns `.None` for unknown tracks or nonfinite times. Linear, smoothstep, steps, cubic Bézier and analytic underdamped, critically damped and overdamped springs support arbitrary seek order. Springs use the system exponential.

Pass two layout rectangles to `motion.invert(first, last, progress)` or use `FlipAnimator` to pair many snapshots by stable key. Apply the result as translation and scale about the final box's top left. The host owns playback and drawing.

## Paths and color

For a path animation, create `TrimPath.make(alloc)` and call `prepare(segments, tolerance)` with [SVG segments](../svg/path.silk). The positive tolerance is in user-space units. Preparation caches flattened geometry and cumulative arc lengths. Check for failure before reading `length()`. The SVG flattener limits depth and vertex count.

Call `trim(start, end, offset, &mut output)` for each frame with a reusable `Vec<Segment>`. The function sorts and clamps the endpoint fractions, wraps the offset modulo one and measures along all subpaths. It never connects separate contours. A full-span trim preserves closed contours. The output is cleared on failure. Partial trims seek by binary search and only visit the requested segments.

`mixOklchLinearRgba(a, b, t)` takes straight linear-sRGB `std.color.Rgba` values and interpolates using the shorter OKLCH hue arc.

`trimPath` and `measurePolylineLength` are one-shot helpers for callers that do not keep a `TrimPath`.

## UI bridge

`motion.wire` decodes the checked browser UI wire into a `Batch` of calls. `motion.isolate` applies a batch inside a `SurfaceNamespace`, so local node, resource, font family and keyframe IDs from several surfaces never collide in one shared tree. A failing call reports its wire index and the earlier calls stay applied.

`UiHost` keeps one root and namespace per surface on top of any tree that implements `UiHostTree`. It handles surface create, resize, scale and destroy, logical resize events, root event rewriting to `FIRST_ROOT`, hit tests in local IDs and the four slot `LayeredLru` that decides which layered renderer bakes a surface. Baking into textures lives in `motion/gpu`.

`StyledUiTree` implements `UiHostTree` on the real silkui `Tree`, `Styled` and `Shaping`, with one tree per surface root over node storage the caller provides. It hit tests through silkui and builds the hit mirror from the paint stack (z-index, pointer-events, rounded corners). `SurfaceBaker` in `motion/gpu` bakes a surface by painting it with silkui `ScenePainter`, rasterizing on the CPU with `graphics.scene_cpu` and uploading the pixels. `bakeSurfaceIfDirtyGpu` draws the same scene with a `UiRenderer` into an RGBA8 target instead; `PainterGpuAtlas` uploads the painter's glyph and image atlases. A gate checks it against the CPU bake. `TreeUiPass` feeds a painted tree into the render graph's UiEncode pass, which Fixture C (gate 6) uses with the original tolerances. `settleImmediateStyleAndLoads` settles image and icon loads as failed, as upstream does. `makeWithBase` starts a tree from a `FontRegistry` base database (`baseRef`).

Surfaces bake at their device scale, as the original Silk's `UiHost` does: a root is laid out at the physical size divided by `setSurfaceScale` and painted with the silkui painter at that scale, so boxes land on device pixels and glyphs are rasterized at the device size. A scale change restarts the painter's glyph atlas, and `PainterGpuAtlas` uploads it again (`reuploads`). The HiDPI gate checks both bake paths at scale 2.

Known gaps against the original Silk:

- Live SVG ops in a UI batch are checked and counted but not drawn by `StyledUiTree`. The animated SVG gate goes through `gfx_svg`'s `SvgHost` instead.
- The registry does not alias sans-serif and serif to the first base font as upstream does. silkui has no family of that name, so it falls back to the first installed face that has the glyph. That is the same face unless a bold or italic face of the first family is also registered, where upstream's alias picks the matching style. No upstream gate depends on the difference.

## Text, captions and planes

`motion.registry` is the font registry. `buildTextOutlinePath` turns text in a variable font into a vector path at given axis settings, and `fillTextCoverage` and `strokeTextCoverage` rasterize it on the CPU. `CaptionBinder` maps caption tracks to text nodes by content hash and produces kinetic glyph offsets from a timeline. `MotionClock.seek` resyncs a `MotionTree` and applies those offsets. `LayoutPlane3D` maps a UI surface onto a plane in 3D and picks it with a ray.

## CPU oracle

`CpuOracle` mirrors the atlas pages and surface textures a GPU renderer sees and draws the same retained scene on the CPU. GPU tests compare against it with the frame tolerance.

## GPU package

`motion/gpu` (package `motion_gpu`) draws vector text into a `gpu_scene` and wraps a `UiRenderer`, atlas and `MotionClock` in `MotionHost`. Its tests in `motion/gpu/tests` need a WebGPU device. Set `SILK_GFX_CPU_ONLY=1` to run only the CPU parts.

Offline export lives in `motion_export`. The canvas bridge into the full 3D renderer is not ported yet.

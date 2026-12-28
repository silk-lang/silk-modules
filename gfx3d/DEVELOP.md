# From scene light to a PNG

`Develop` converts an opaque, scene-linear `Image` to an 8-bit sRGB `Image` on the CPU. Keep the linear original. You can change the exposure, lens effects or grain and make another print without rendering again.

## First print

Use the `Image` returned by [capture](EXPOSURE.md), or decode a supported scene-linear Radiance HDR image with `Image.decode`. Given that image, this is the whole display step:

```silk
import gfx3d as g
import std.mem { AllocRef }

fn still(heap: AllocRef, linear: &g.Image) -> Result<bool, g.Error> {
  var look = g.Develop.filmic()
  look.stops = 0.25
  look.grain = 0.012
  var display = try look.apply(heap, linear, 42, 13)
  return display.savePng(heap, "sample.png")
}
```

`42` is the absolute frame number and `13` is a caller-chosen seed, both `u32`. Use `0, 0` for an ordinary still. `savePng` can replace an existing file. For exclusive creation, split renders or resuming a sequence, pass the same look and seed to [frame export](FILM.md) instead of applying a second display step.

For an unstyled reference start with `g.Develop.neutral()`. This selects **`Tone.None`**: clip at white, encode sRGB and round, with no other changes. **`Tone.Neutral`** is a different choice: it softens bright highlights and the toe. `g.Develop.filmic()` changes only the tone to `Tone.AgX`. Neither constructor adds grain, auto exposure or a color cast. Start with a constructor, not a zero-initialized descriptor.

## A reusable look

```silk
fn softGlass() -> g.Develop {
  var look = g.Develop.filmic()
  look.stops = 0.25
  look.balance = g.Color.linear(1.05, 1.0, 0.9)
  look.contrast = 1.05
  look.saturation = 0.95
  look.vignette = 0.12
  look.diffusion = 0.08
  look.radius = 6.0
  look.glow = g.Color.linear(0.08, 0.04, 0.02)
  look.threshold = 0.8
  look.grain = 0.012
  return look
}
```

This scatters 8% of the incoming light and adds a warm halo only where the original scene has bright sources. Both share one Gaussian blur. To isolate the halo, set `diffusion` to zero. Set `glow` to `g.Color.linear(0, 0, 0)` as well to skip the blur entirely. Radius is in **output pixels**: halve it at half resolution for similar framing, within the limits below.

| Field | Neutral default | Valid values and units |
|---|---|---|
| `tone` | `.None` | `.None`, `.Neutral`, `.AgX` (filmic default), `.Aces` |
| `stops` | 0 | −16 to 16 EV. +1 doubles light. |
| `balance` | `(1, 1, 1)` | Linear RGB multipliers, 0 to 4 each. |
| `contrast` | 1 | 0.25 to 2, power around linear 0.18. |
| `saturation` | 1 | 0 to 2. Zero gives linear luminance; values above 1 boost color. |
| `vignette` | 0 | 0 to 1, fraction lost at the corners of a 2D frame. |
| `diffusion` | 0 | 0 to 1, fraction redistributed by the blur. |
| `radius` | 4 | 0.25 to 10 pixels, Gaussian standard deviation. |
| `glow` | `(0, 0, 0)` | Linear RGB gains, 0 to 1 each, applied to excess luminance. |
| `threshold` | 1 | 0 to 65504, scene luminance **before** exposure. |
| `grain` | 0 | 0 to 0.1, approximate RMS in normalized display units at mid-gray before quantization. `0.02` is about five 8-bit codes. |

All limits are inclusive; all numeric controls must be finite, even when an effect is off. `try look.validate()` checks the controls without allocating or requiring a frame. `apply` also checks them.

## Processing order

1. Capture and integrate light first, including camera motion and shutter sampling. Develop **one** image per completed exposure. No camera or temporal state lives in `Develop`.
2. Mix the original with its diffuse layer and add the blurred, tinted positive part of `luminance − threshold`. The normalized separable Gaussian extends to `round(4 × radius)` pixels on either side and reflects at the edges. The vignette uses squared distance from the center on each axis; a one-pixel axis is centered.
3. Apply exposure, balance and vignette in linear light, then contrast and saturation. Apply the chosen tone curve and sRGB encoding. The curves follow the `gfx3d` screen shader, but this path does not replay `Scene` display effects, temporal exposure or GPU dithering.
4. Add one layer of spatially correlated monochrome grain, strongest in the midtones, then clamp and round to 8 bits. With grain off, the seed and frame have no effect. With it on, the same input, settings, frame and seed repeat in the same build, regardless of seek order. No reset or preroll is required. Allow rounding differences across machines and math libraries.

## Ownership, limits and recovery

- `apply(heap: AllocRef, linear: &Image, frame: u32, seed: u32) -> Result<Image, Error>` borrows its input only during the call. The look is copied. The caller owns the result; keep its allocator alive until the image drops. No scratch survives the call.
- Input: 1–16384 pixels on each axis, top row first, `Image.pixels` empty, `Image.hdr` exactly `4 × width × height` tightly packed `f32` values in RGBA order. RGB must be finite, in `[0, 1e12]`, with linear sRGB primaries. Alpha must be 1. Composite transparencies in linear light first. The storage format cannot detect display values manually copied into `hdr`.
- Output: same dimensions, empty `hdr`, opaque `pixels` in `0xAABBGGRR` order. A display `Image`, including a decoded PNG or this result, fails as input. Use the original linear capture, **not** a decoded legacy `saveFrames` PNG. Legacy rendering and its defaults are unchanged.
- `Error.Image` gives the invalid field or input requirement via `problem.message()`. For example, correct `radius = 0` to `radius = 4` and disable the lens via `diffusion` and `glow`. `Error.OutOfMemory` means no result was returned; reduce resolution or disable the blur and retry. Neither error changes the input. PNG encoding and file errors are separate from developing.
- Budget 16 bytes/pixel for the existing input and 4 for the result. Diffusion or glow adds two 12-byte/pixel RGB planes at peak. This excludes allocator overhead and PNG/file buffers. Processing is linear in pixel count at fixed settings, with two extra passes of `2 × round(4 × radius) + 1` taps if the blur is on. There is no GPU requirement for this stage.

## Verification and timing

From `gfx3d`, run `silk test --backend=direct -O3 -- --no-cache --filter=develop` and repeat with `--backend=llvm`. The fixtures check known sRGB and tone codes, a Gaussian impulse and reflected strip, a frame seek, grain amplitude, invalid images, retries and allocation failures.

For a timing comparison, build a consumer with `-O3`. Use a 960×402 opaque linear frame, compare `Develop.neutral()` and `softGlass()` at frame 42, seed 13, and time only `apply` with `std.time.Instant`. Take the median of three runs per look. Pass a `std.mem.metrics.MeteredAllocator` to `apply` to separate requested memory from process RSS. Exclude reading, rendering and writing the frame. On an M1 Max with Silk 11966, neutral measured about 13 ms direct / 12 ms LLVM; `softGlass()` about 99 ms / 91 ms. Peak requested bytes excluding the input were 1,543,680 and 10,805,760 respectively. These are CPU measurements, not a real-time playback guarantee.

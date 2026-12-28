# Watch water follow the weave

Two horizontal silk squares each receive **10 mg** of water in the centre. Only the fibre direction changes. The wet mark spreads sideways on the left and vertically on the right, following the three brass marks below each swatch. The camera and fabric stay still.

## Measure the spread without a GPU

From `wetness/fabric`, run:

```sh
silk run -O3 -- check
```

After two seconds, expect about **7.99 mm along the fibres and 2.12 mm across**, with 10 mg retained and no runoff per square. These are mass-weighted RMS distances from the deposit centre, not the lengths of the visible stains. [The check](check.silk) measures the cell masses directly. It does not infer water content from rendered pixels.

The first two rows swap the fibres by 90°. Each trial requires at least twice the spread along the fibres as across them. The last two rows halve the step frequency and the grid resolution separately. Each width must stay within 5% of the first row. The check also exercises dry stepping, an invalid footprint followed by a valid dose, reset, nonnegative cells and a relative mass tolerance of `1e-8`.

## Render the same experiment

Use a [prepared Dawn library](../../gpu/README.md) for pictures. Pass its path explicitly; replace the macOS filename if needed. From the same directory:

```sh
out=$(mktemp -d)
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
silk run -O3 -- still "$dawn" "$out/dry.png" 0
silk run -O3 -- still "$dawn" "$out/wet.png"
silk run -O3 -- motion "$dawn" "$out/view-"
```

Compare `dry.png` and `wet.png` at 960×540. The still uses eight spatial samples at 2 s. Play `view-00.png` through `view-47.png` at 24 fps. The 640×360 frames use four spatial samples each, after every five 120 Hz steps, from 1/24 s through 2 s. There is no shutter averaging. The centre can lighten as the same mass spreads over more area.

The optional last argument is **whole milligrams per swatch**, 0–100, default 10. Try an invalid dose, then reuse the same output name with a larger valid dose:

```sh
silk run -O3 -- still "$dawn" "$out/more.png" 101
silk run -O3 -- still "$dawn" "$out/more.png" 25
```

The first command intentionally fails before opening a renderer or writing a file. At 25 mg the dark marks are easier to see. If the output already exists, choose a fresh filename or prefix. All names are checked before rendering, but this does not reserve them. Use a separate directory per writer. Create missing parent directories first. After a mid-sequence failure, keep or remove partial output and retry with a new prefix.

## Use the film in Silk

This is the left-hand swatch, with no graphics dependency in the simulation:

```silk
import std.mem { AllocRef }
import wetness as w

fn centre(heap: AllocRef) -> Result<f32, w.WetError> {
  var cfg = w.Config.fabric(96, 96, 0.0005)
  cfg.v = { 0, 0, -1 }
  cfg.open = false
  cfg.saturation = 0.12
  var film = try w.Film.new(heap, cfg)
  try film.deposit({ 0.024, 0.024 }, 0.002, 10e-6)
  for (var tick: usize = 0; tick < 240; tick++) {
    _ = try film.step(1.0 / 120)
  }
  return film.sample({ 0.024, 0.024 })
}
```

| Setting | Meaning in this experiment |
| --- | --- |
| Grid | 96×96 cells at 0.5 mm, covering 48×48 mm. Coordinates and the 2 mm deposit radius are in metres in code. |
| Axes | U points along world +X. Changing V from +Y to −Z lays the fabric flat. Gravity has no in-plane component. The boundary is closed. |
| Transport | Fabric defaults: `along = 16e-6`, `across = 1e-6` m²/s. `angle` turns from U toward V in radians: 0 on the left, π/2 on the right. |
| Retention | The default 0.03 kg/m² threshold affects gravity drift, not spreading. This level experiment has no drift. |
| Appearance | `saturation = 0.12` kg/m² maps to wetness 1. Higher local mass is still counted. This overrides the fabric default of 0.11. |

For an isotropic control, set `cfg.across = cfg.along` in [wick.silk](wick.silk) before creating the film. Render again: both marks should be round in material coordinates even though the visible weave still differs. Restore the original settings before running `check`. For other directions use the [wetness guide](../README.md): strong contrasts such as 16:1 do not support every angle. If `.Stencil` is returned, use a grid axis or reduce the contrast. To reproduce `.Footprint`, move the 2 mm disk to `{ 0.001, 0.024 }`; put it back at the centre and retry on the unchanged film.

## From kilograms to silk

[main.silk](main.silk) samples wetness at cell centres. Texture rows run down the image while film V runs toward the back of the table, so it reverses the row order. A linear RGB multiplier interpolates from white when dry to `(0.10, 0.075, 0.08)` at saturation. The blend weight `1 − (1 − wetness)⁴` makes light wetting visible against the weave at video resolution. This is an illustrative colour response, not a measured optical law or a separate dye simulation. It never changes the film or its mass ledger.

`Image.set` encodes that tint. `Scene.updateTexture` replaces the image without rebuilding the mesh. The resulting material is lit and developed once with `Develop.filmic()` for sRGB PNG output.

[swatch.silk](swatch.silk) uses a [checked textile](../../gfx3d/TEXTILES.md). Its warp starts along texture V, so the horizontal sample uses a quarter turn and the vertical one uses zero. Repeating once over 0.048 m also scales the weave coordinates. Multiplying the desired 2,400 threads/m by 0.048 compensates for that scaling.

Each film owns its storage (150,528 bytes of numeric arrays at 96²). The caller supplies the allocator. Read `cells()` before the next mutation, copy `ledger()` for persistent totals, and `reset()` to reuse the allocation. The scene owns each transferred image. Resources drop at scope exit. No mesh deformation, drops, evaporation or two-way transfer are simulated. For downhill runoff see [stone](../stone/README.md).

To benchmark, run `silk build --backend=direct -O3` and replace `silk run -O3 --` with `/usr/bin/time -l .silk-cache/out/fabric`. Repeat with `--backend=llvm` and new paths. On an M1 Max, Silk 11966 and Metal, the direct/LLVM runs took 0.31/0.34 s for `check`, 0.73/0.72 s for the still and 3.46/3.40 s for 48 frames, excluding compilation. Peak RSS was under 3 MiB for `check` and 157 MiB for rendering. The sequence used 22,505,718 bytes.

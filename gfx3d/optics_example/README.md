# A glass of blue water

Start with an empty tumbler. A striped wall makes it easy to see which rays bend, and the brass rings mark the bottom of the glass. All shapes and lighting are generated here.

From `gfx3d/optics_example`, with `silk` on `PATH` and [Dawn prepared](../../gpu/README.md), run this macOS example. For another build, substitute its absolute library path. The path is an argument to the renderer.

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
out=$(mktemp -d)
silk run -O3 -- "$dawn" clear "$out/clear.png"
```

Open `clear.png` in `$out`. The bright rim and the small shift in the stripes come from a 3 mm wall. In `studio.silk`, `profile` lists (radius, height) pairs in metres, outside first and back down the inside. These are the material and mesh calls for an intact cup:

```silk
var wall = g.Optics.glass(0.003)
wall.ior = 1.52
var cup = scene.mesh(g.lathe(heap, &profile, 128))
scene.add(cup, try wall.material())
```

## Change one optical property

```sh
silk run -O3 -- "$dawn" dye "$out/thin.png" 10
silk run -O3 -- "$dawn" dye "$out/blue.png" 20
silk run -O3 -- "$dawn" dye "$out/deep.png" 40
silk run -O3 -- "$dawn" covered "$out/covered.png" 20
```

`dye` removes the front 44% of the glass circumference to expose a second lathed surface. Its optional last argument is **normal optical thickness in whole millimetres** (default 20). Changing it moves no vertices. Compare the tint and the stripe positions at the centre and edges. The display PNG is sRGB; the numbers printed by `medium.silk` are linear fractions before reflections, lighting or display processing.

| Setting | Value and interpretation |
| --- | --- |
| Water | `g.Optics.water(depth)`, index 1.33, roughness 0.05; `depth` is in metres |
| Dye | `g.Color.of("#61e5f3")` decoded from sRGB, transmission at 0.020 m for full concentration |
| Normal | Incoming −Z, outward +Z. At 20 mm, RGB ≈ (0.120, 0.784, 0.896) |
| Grazing | Incoming (4, 0, −1), same normal. Refraction increases the internal path to 29.24 mm |
| Two passes | Multiply two normal RGB transmissions component by component. Red ≈ 0.0143, as for one 40 mm pass |

**Why does `covered` look nearly empty?** It restores the full front wall without removing the blue fill. Each surface samples an opaque background, so the front glass cannot refract the dyed surface behind it. Compare with `clear.png`: shadows can still change. The two-pass calculation describes absorption alone, not the rendered stack. The renderer uses a parallel slab, not measured entry and exit points, curved-wall transport, caustics or nested media. See [Optics](../OPTICS.md) for the light path and shadow approximations.

This is an opt-in change from `g.water()` and `g.glass()`. Keep the old presets for existing pictures. For the checked slab, put dye in `absorption` only: the returned material already has a white base and full transmission. Applying the dye as a second base colour would tint it twice.

## Move from the rim to the full glass

```sh
silk run -O3 -- "$dawn" move "$out/view-" 20
```

Play `view-0.png` through `view-47.png` at 24 fps. `move` takes a **prefix**, with no zero padding. The camera eases from a close edge view to the still pose over two seconds. It uses 640×360, four samples per sharp frame, one renderer. The stills use 960×540 and eight samples. Geometry stays fixed; no motion blur or simulation is needed.

## Use a recorded liquid surface

The [tilted pour](../../liquid_gpu/example/README.md) has a rectangular tank. The following separate commands capture it once, check the recording on the CPU, then render it without the solver. Skip capture if you already have a take. Only the capture and rendering commands need Dawn.

```sh
(
  cd ../../liquid_gpu/example || exit 1
  silk run -O3 --target pour -- "$dawn" "$out/tilt.take" 70
  silk run -O3 --target inspect -- "$out/tilt.take"
)
silk run -O3 -- "$dawn" replay "$out/jet.png" "$out/tilt.take" 270
silk run -O3 -- "$dawn" replay "$out/pool.png" "$out/tilt.take" 500
```

The last argument is a whole number of milliseconds. At 270 ms the jet curves right and down; at 500 ms the pool is larger. `replay.silk` checks the 32×28×24 grid, 5 mm cells and origin (−80, −20, −60) mm before allocating a frame. It samples by time, including between the 24 fps samples. This is an inspection of a supplied recording, not a check against a particular solver revision.

`liquid.surface(heap, &frame, 0.35)` extracts the preview mesh. `g.Geometry.from` copies its positions and indices for the scene. The tank and nozzle are display proxies, with the front and lid omitted. Coordinates remain in metres, Y up, −Z forward. The simulation is never reshaped to fit the tumbler.

Both meshes call `water` in `medium.silk`. For the tilt, the reference distance becomes 20 mm divided by the volume-weighted mean dye concentration. Zero dye leaves a clear slab. This models one average concentration at a fixed 20 mm optical thickness, not local mixing or thickness by pixel. The CPU reader uses `liquid`, not `liquid_gpu`. The clip closes after sampling, the frame and surface drop after scene construction, and the renderer and scene release on return. The caller supplies the allocator throughout.

## Errors and measurements

- Try `dye` with `1000001` mm. The error names optical thickness; retry the same output with `20`. For an invalid absorption distance, set the numerator in `medium.silk` to `0.0f`, then restore `0.02f`. Validation happens before opening the renderer.
- Replay accepts 0–500 ms for this recording. The first sample is empty: try `270` instead. Rebuild damaged takes or use the matching tank grid. To change the dye amount without changing optical settings, record `25` instead of `70` to a **new** take.
- Use a writable, existing parent and a separate `mktemp -d` per job. Stills check their path and `move` checks all 48 paths before opening the renderer. This is not a reservation: a concurrent writer can be replaced. A failed sequence may leave finished frames; retry with a new prefix.
- To measure without compilation, run `silk build -O3 --backend=direct` and `/usr/bin/time -l .silk-cache/out/optics_example "$dawn" move "$out/bench-" 20` on macOS. Repeat with `--backend=llvm` and a fresh prefix. Budget 60 MiB for the sequence and 5,591,256 bytes for the optional take. Capture is separate from rendering.

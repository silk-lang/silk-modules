# A pleated silk lamp

Start with the whole lamp, then move the camera close enough to see the
threads. The shade, ceramic base and lighting are generated in `lamp.silk`.
There are no input files, simulation or window.

Prepare Dawn once with `sh gpu/prepare.sh` from the `silk-modules` root.
From there, run:

```sh
export SILK_DAWN="$PWD/build/gpu/libsilk_dawn.dylib"  # Linux: libsilk_dawn.so
cd gfx3d/fabric_example
out=$(mktemp -d)
silk run -O3 -- still "$out/lamp-"
```

Open `lamp-00000.png`. The warm light comes from inside the shade. A cool
strip across the folds helps distinguish the reflected highlights from the
light passing through the silk. The argument is a **prefix**; keep the
`.frame` receipt with the PNG. Each run needs a fresh prefix.

## Change one thing at a time

```sh
silk run -O3 -- macro "$out/straight-" 0
silk run -O3 -- macro "$out/bias-" 45
silk run -O3 -- macro "$out/fine-" 45 3600
silk run -O3 -- still "$out/no-edge-" 30 1800 0
silk run -O3 -- still "$out/full-edge-" 30 1800 100
silk run -O3 -- lined "$out/lining-"
silk run -O3 -- motion "$out/pull-"
```

The optional whole numbers after the prefix are **degrees**, **threads per
metre**, then **edge percent**, in that order. Omitting them uses `30 1800 25`.
The first two close-ups rotate the weave without turning the folds. Doubling
the thread count halves the spacing. Toggle `no-edge` and `full-edge` at
100% zoom. Watch the narrow faces of the pleats where you look almost
parallel to the cloth: the grazing light changes, not the outline.

`lined` adds a second folded band 70 mm tall inside the lower rim. The
band interrupts the bulb light. Local lights cast opaque shadows here,
so this is a shadow comparison, not a measurement of light scattering
through two fabrics. Neither the extra edge light nor the transmission tint
adds individual fibres, changes the shadow tint or simulates interreflection.

`motion` pulls back from the same front pleat to the full lamp over 48 frames
at 24 fps. The first half keeps the lens aimed at one patch; the second
reframes to include the base. With an optional player, watch at speed with
`ffplay -framerate 24 -loop 0 "$out/pull-%05d.png"`. The sequence uses
640×360 with four samples; stills use 960×540 with eight. Both use a 50 mm
lens, a sharp shutter, a filmic display transform and no added grain.

## Edit the fabric

The smallest change to an existing silk is to set the thread count and
angle in `fabric` in `main.silk`. For example, replace its body with:

```silk
var silk = g.silk("#efb66e")
return silk.textile({ .threads = silk.weave.threads, .angle = g.deg(degrees) })
```

This keeps the preset density and ignores the density and edge arguments.
`textile` returns a new checked material; the original stays usable. The
full example also edits these controls:

| Control | Units and limits | Effect |
| --- | --- | --- |
| `threads` | 1–100000 per metre | Pattern density, independent of mesh detail |
| `angle` | −2π to 2π radians; CLI −360 to 360° | Turns the warp from +V toward +U |
| `sheen` | 0–1, here 0.075 | Thread gloss, independent of light through the cloth |
| `translucent` | 0–1, here 0.24 | Amount of light through the back |
| `tint` | Linear RGB multiplier, each 0–1 | Filters transmitted light; try `.None` for white |
| `edge` | 0–1, CLI 0–100% | Adds soft grazing light |

`Geometry.sheet` gets a rest width of 48 equal crease-to-crease distances
for 24 pleats, not the diameter of the assembled shade. Its UVs measure
metres around and down the fabric. The lining gets its own rest dimensions.
The caller's allocator backs the scene and timeline for one run. `scene.mesh`
takes the generated geometry, `scene.add` gets a material value and the
exporter borrows the scene and timeline.

For a backlight comparison, leave the original `fabric` body in place
and change only `.tint` to `.None`. Run `still` with a fresh prefix. The
front of the shade should look less orange. For the distinction between
the thread gloss and surface sheen, see [Textiles](../TEXTILES.md).

Try `silk run -O3 -- still "$out/retry-" 30 0`. The thread-count error
occurs before drawing. Change `0` to `1800` and reuse that prefix. If you
get a file error instead, create the parent directory or use a fresh prefix;
this example does not overwrite pictures. Existing `g.silk` callers need no
changes. To time the pullback without compilation, run
`silk build --backend=direct -O3`, then on macOS use
`/usr/bin/time -l .silk-cache/out/fabric_example motion "$out/bench-"`.
Repeat with `--backend=llvm` and a new prefix.

# Where does the water go?

Run this from `wetness/stone`. It needs no input files or graphics device:

```sh
silk run -O3 -- check
```

The first rejection is intentional: a 9 mm radius won't fit 2 mm from an
edge. The program checks that nothing was added, moves the dose to the
centre and tries again. On level stone the patch spreads equally along
both axes. On a 30° slope its centre of mass moves about 22.8 mm downhill
in half a second. Reversing the slope reverses the sign.

Read the first 120 Hz row: after 2 seconds, about **20 mg remain on the
stone and 230 mg have left the front edge**. The last two columns add up
to the original 250 mg. `check.silk` sums the cells and the four outlet
strips independently of the ledger. It also checks the dry reset, compares
60 and 120 Hz and doubles the cell size from 1 to 2 mm without resizing the
stone. The limits are 4 mm for the centroid comparison and 1e−8 relative
error for mass.

## Try the same patch in your program

```silk
import std.mem { AllocRef }
import wetness as w

fn slope(heap: AllocRef) -> Result<w.Ledger, w.WetError> {
  var cfg = w.Config.stone(120, 80, 0.001)
  cfg.v = { 0, 0.5, -0.8660254 }
  var film = try w.Film.new(heap, cfg)
  try film.deposit({ 0.06, 0.04 }, 0.009, 0.00025)
  for (var tick = 0; tick < 240; tick++) try film.step(1.0 / 120)
  return .Ok(film.ledger())
}
```

The front left corner is `(0,0)` in **metres**. U points right; V runs
uphill toward the rear. Gravity points down in world space, so water exits
at `.LowV`. The film owns its buffers (156,800 bytes at this resolution)
and releases them on scope exit. To collect the water, read the borrowed
`film.outlet(.LowV)` **inside** the loop after each successful step, once
per step ID. Each entry is kg for that interval, not a rate. The next
step replaces the strip. `reset()` starts a new run on the same storage.

Edit the descriptor before `Film.new`. Try `cfg.speed = 0.0475` for half
the default drift speed, `cfg.retention = 0` for no pinned layer, or
`cfg.open = false` for closed edges. `cfg.saturation = 0.16` instead of
0.08 kg/m² changes the material response without changing the mass ledger.
See the [wetness guide](../README.md) for the other coefficients and limits.

## See the material change

For rendering only, pass the full path to your prepared Dawn library.
From this directory on macOS, with a standard `silk-modules` build:

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
out=$(mktemp -d)
silk run -O3 -- still "$dawn" "$out/dry.png" 0
silk run -O3 -- still "$dawn" "$out/wet.png"
silk run -O3 -- still "$dawn" "$out/less.png" 50
silk run -O3 -- motion "$dawn" "$out/slope-"
```

Compare `dry.png`, `wet.png` and `less.png` at 0.5 s. The optional
dose is a whole number from 0 to 1000 **mg**, default 250. A negative dose
fails before rendering; correct it and retry. `still` uses the exact output
filename. `motion` adds a two-digit number and `.png` to the prefix. The
directory must exist. Use a unique directory for each job: the program
checks for existing outputs before rendering, but doesn't lock the files
against concurrent writers.

Play `slope-00.png` through `slope-47.png` at 24 fps. Short ticks are
2 mm apart; long ticks mark 10 mm. The dark region moves toward the front,
then fades as most of the mass leaves the slab. The last image reports
47/24 s, not the 2 s measured by `check`. There are five 120 Hz steps per
frame interval. Sharp stills use 960×540 and eight samples; motion uses
640×360 and four. Sampling light never advances the film.

`studio.silk` flips image rows to match the uphill V axis and samples
wetness at three texels per mm. Four extra texels around the face extend
its edge values so filtering doesn't wrap runoff to the rear. The scene
owns the color and roughness textures. Each frame updates both from the
same field: full wetness scales linear color by 0.23 and lowers roughness
from 0.78 to 0.16. The renderer lights that material before filmic PNG
conversion. These are illustrative settings, not measured stone properties.
There is no liquid geometry, evaporation, drop formation or feedback from
the picture into the simulation.

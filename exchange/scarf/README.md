# What bends the scarf?

Run `silk run -O3 -- check` from `exchange/scarf`. This needs no GPU,
files or precomputed simulation. It runs the same pinned scarf three ways:

- **Dry:** no water. Gravity settles the cloth.
- **One-way:** water hits the moving surface, but cannot push or load it.
  The cloth should follow the dry trajectory.
- **Coupled:** impacts change velocity. Water on the sheet adds inertia and
  weight. The changed surface can catch water it has already shed.

The check also rejects a negative mass, retries with a valid dose, replays
on a fresh sheet and world, and runs a second experiment at half the dose.

## Try a single pulse

This is enough to fire one 35 mg parcel at a scarf from 4 cm away. Call
`pulse` with your allocator. `hits` should be positive after one second.

```silk
import exchange as x
import gfx_math { Transform }
import physics as p
import solids { Grid }
import std.mem { AllocRef }

fn pulse(heap: AllocRef) -> Result<x.Ledger, x.Error> {
  var sheet = p.Soft.cloth(heap, Transform.identity(), 0.24, 0.09, 24, 9)
  if (sheet.failed() || !sheet.pinCorners(.Top)) return .Err(.Sheet)
  var world = p.World.new(heap)
  var grid = match Grid.new({ -0.2, -0.2, -0.2 }, 0.01, 40, 32, 32) {
    .Ok(value) => value,
    .Err(_) => { return .Err(.Grid) },
  }
  var cfg = x.Config.new(grid)
  var run = try x.Session.new(heap, &sheet, cfg)
  try run.emit({ 0, 0.02, 0.04 }, { 0, 0, -1.6 }, 35e-6)
  for (var tick = 0; tick < 240; tick++) try run.step(&mut sheet, &mut world, 1.0f / 240)
  return .Ok(run.ledger())
}
```

Change the last argument of `emit` to `17.5e-6` for half the mass. It is
**kg per parcel**, not kg/s. Positions are in metres, velocities in m/s,
time in seconds, +Y up. To try passive contact, set `cfg.mode = .OneWay`
before creating the session. Use the same sheet and world throughout;
`run.step` already advances the cloth. Copy the positions and free parcels
you want to keep before the next edit. See [exchange](../README.md) for
ownership, limits and errors.

## Watch the comparison

Pass the path to an existing Dawn library. For the standard macOS build:

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
out=$(mktemp -d)
silk run -O3 -- still "$dawn" "$out/scarf.png"
silk run -O3 -- motion "$dawn" "$out/frame-"
```

The still shows **0.5 seconds**, at 1440×540 and eight light samples.
Play `frame-00.png` through `frame-47.png` at **24 fps**, normal speed.
Each 1152×432 image uses four light samples and one sharp pose. Frame 0
precedes emission; frame 12 matches the still. Watch the top edge between
the pins. The short ticks beside each view are 1 cm apart in the image
plane. Cyan balls mark free parcels at their actual positions, with radii
computed from mass at 1000 kg/m³. A parcel hidden by the scarf or outside
the picture may still be in the simulation.

The comparison uses the same 24 × 9 cm sheet as `pulse`, with the dry
mass scaled to 40% of the default (80 g/m²). Both wet runs emit 24 parcels
at 48 Hz, sweeping eight fixed X positions three times. The source never
follows the cloth. All runs use 240 steps/s for two seconds with the same
camera, material, light and two fixed corners. To change the amount in
both renders, edit `DOSE` in `scarf.silk`; restore it for the reference
checks. Changing a step rate can also change the dry cloth motion. Compare
each wet run to a fresh dry run at the same rate.

## Read the numbers

With the original settings expect about 20 mm of peak backward motion
relative to one-way. The first impact pushes toward −Z. The added weight
points down (−Y), measured from the free cloth points' change in mass.
Neither the positions nor the shading include a hand-drawn sag.

At two seconds the coupled run accounts for about **840 mg = 24.66 mg on
the scarf + 0 mg in flight + 815.34 mg outside the domain**. The check
sums these three quantities independently and requires balance to 1e−8
relative to supply at every step. Water waiting to drain still belongs
to the scarf. The `returned` total is **throughput**, not a fourth stock:
the reference run has 24 first hits and 31 later crossings. The same
water can leave, hit again and leave again, so about 1872 mg passes from
cloth back into flight. A smaller pulse need not leave less water on the
scarf, because it can follow a different path.

This is a point-parcel model, not a pressure or spray solver. The marker
radius does not affect contact. Excess water rides the material contact
until the gravity-based drainage delay expires, then takes the local cloth
velocity. No lateral wicking or collisions between parcels are modeled.

Keep each render job in a new directory. Existing outputs are checked,
not locked against concurrent writers. After a file error, retry in a
fresh directory. After a failed simulation step, start again from the
initial sheet, world and session rather than continuing a partial step.

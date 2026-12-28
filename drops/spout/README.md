# Catch a drop leaving a brass spout

From `drops/spout`, start without a graphics device or any input files:

```sh
silk run -O3 -- check
```

A dry spout with a 1 mm **contact radius** holds a 3 mg dose. At a constant
40 mg/s, expect the first drop near 0.95 s and a second near 1.89 s. Each
carries about 37 mg. The reported depth is the drop's centre of mass below
the lip, not the bottom of the drop. The first two reports come from one
continuous feed; the third is the first release of a fresh 48 kHz run.

`check` retries after a bad radius and a zero time step, checks the event
IDs and accounts for both drops, even though the sampled shape shows only
the most recent one. It also checks first release at 24 and 48 kHz (within
2 ms and 2% mass), samples across the split out of order and compares 10 ms
of fall with ballistic travel (within 1 µm). The mass tolerance is 1e−8
relative to the supplied dose.

## Feed the spout yourself

This helper returns the first release, or `None` if nothing separates in
two seconds. Each call supplies the **mass for the interval**, not the rate:
40 mg/s × 1 ms = 40e−9 kg.

```silk
import drops as d

fn firstDrop() -> Result<Option<d.Event>, d.DropError> {
  var tap = try d.Attachment.new(d.Config.water(0.001))
  for (var tick = 0; tick < 2000; tick++) {
    var interval = try tap.step(0.001, 40e-9)
    if let .Some(event) = interval.event { return .Ok(.Some(event)) }
  }
  return .Ok(.None)
}
```

The attachment owns its fixed storage. `tap.reset()` restores the initial
state. `tap.sample(seconds)` takes an absolute time **inside the last
successful interval**, including both endpoints. At the release time it
returns separate attached and falling profiles. Sampling never feeds more
water. To go further back, reset and replay the same intervals, as in
`main.silk`. See [drops](../README.md) for the parameter limits and
[hem](../hem/README.md) for feeding from a wet surface instead of a tap.

## See the neck and release

For these optional renders, pass a prepared Dawn library. The following
uses the standard macOS build from `drops/spout`; substitute an absolute
library path for another build.

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
out=$(mktemp -d)
silk run -O3 -- still "$dawn" "$out/drop.png"
silk run -O3 -- still "$dawn" "$out/faster.png" 50
silk run -O3 -- still "$dawn" "$out/wider.png" 40 1250
silk run -O3 -- motion "$dawn" "$out/frame-"
```

Both modes accept optional whole numbers: flow in **mg/s**, then contact
radius in **µm** (default `40 1000`). The 50 mg/s drop releases earlier.
A wider spout at the original flow holds more water before release. Compare
the printed times: each still catches its own drop **0.5 ms before** the
measured split, not at a common time. Short ticks mark 1 mm; long ticks
mark 5 mm. The nozzle and gauge are fixed.

Play `frame-00.png` through `frame-47.png` at 24 fps. This is **slow
motion**: one millisecond per frame, about 41.7 times slower than real time.
The replay starts 31.5 ms before release and ends 15.5 ms after. Compare
the narrow neck in frame 31 with the gap in frame 32. The tap shuts off at
the end of the 1 ms interval containing release. No drop is inserted at a
chosen time. Stills are 960×540 with eight light samples, motion 640×360
with four. The shutter is sharp; each image uses a single fractional pose.

`profile.lathe()` converts downward depth to Y-up metres. The renderer
revolves both nonempty profiles and updates the meshes, then develops the
linear image to a filmic PNG. The blue tint uses a fixed 3 mm optical slab,
not traced paths through the curved drop. The model carries the released
shape in free fall without oscillation, air drag, splash or impact.

## Diagnose a failed run

- Try `1 1000`: no release within the two-second search means no picture.
  Retry with `40 1000`. A timeout is not proof the drop can never detach.
- `40 0` rejects the radius. Use 500–2000 µm. Flow must also fit the
  radius-dependent `Config.maxFlow()`; this model is for dripping, not jets.
- Use a new directory per job. `still` takes an exact filename; `motion`
  takes a prefix. The program checks for existing files before rendering
  but doesn't lock them against concurrent writers. If a write fails, keep
  any finished frames and retry in a fresh directory.

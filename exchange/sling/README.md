# Catch water in a sling

From `exchange/sling`, run `silk run -O3 -- check`. No GPU, files or
precomputed poses are needed. Look for a negative first Y impulse, a
positive **extra downward travel** and some water still attached after 2 s.

The three slings share a clock, camera and starting shape. Left to right:

- **Dry** gets no water. Gravity draws the slack sheet into a trough.
- **One-way** catches and sheds water without changing the cloth's motion.
- **Coupled** receives the same pulses. Impacts change velocity, and the
  cloth carries the extra mass until it drains. Watch the pale front edge
  dip near the nozzle relative to the middle panel.

## Change the load

In [experiment.silk](experiment.silk), change `DOSE` from `0.000125` to
`0.000075` and rerun `check`. This is kg **per pulse**, not kg/s. The total
in each wet run falls from 3000 to 1800 mg. On the reference run the peak
extra travel at 240 Hz dropped from 5.52 to 4.24 mm. Restore the original
value for the comparison below.

| Setting | Starting value |
| --- | --- |
| Cloth | 24 × 12 cm at rest, 16 × 8 cells, 5.76 g before pinning |
| Supports | Both side edges fixed 22 cm apart; +Y up, gravity −9.81 m/s² |
| Nozzle | (18, 90, 16) mm, velocity (0, −0.55, 0) m/s |
| Timing | 24 pulses at 48 Hz, first at 0.25 s, no retargeting |
| Water | 1000 kg/m³, retention 0.18 kg/m², drainage length 9 mm |
| Domain | 32 × 28 × 20 cells of 1 cm, minimum (−16, −16, −10) cm, 32 packet slots |

`Run.new` places and pins the sheet before creating the session. `Trial.step`
emits before each scheduled advance. The session advances the sheet too;
don't step it separately. Copy borrowed positions, held kg or free parcels
before the next change. To reset, create a fresh trial, including its sheets
and worlds. The check rejects a negative dose before retrying the normal
schedule. If an edited nozzle is outside the domain, move it inside (upper
faces excluded) and restart. See [exchange](../README.md) for error recovery.

## Render the comparison

Use an existing Dawn library. For a standard macOS build from this directory:

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
out=$(mktemp -d)
silk run -O3 -- still "$dawn" "$out/sling.png"
silk run -O3 -- motion "$dawn" "$out/frame-"
```

The still is 1440 × 540 at 8 samples, 0.5 s. Play `frame-00.png` through
`frame-47.png` at **24 fps** for two seconds of real time (1152 × 432,
4 samples). Frame 00 is at 1/24 s; frame 11 matches the still's time. Each
command starts from rest at 240 Hz. Use a fresh directory per job: filenames
are checked up front, not locked. If rendering fails, earlier frames may remain.

Pale blue marks incoming parcels; cyan marks water back in flight. Spheres
show equivalent volume, not collision radii. The solver sweeps points against
moving triangles. Excess water rides the material point for about 43 ms,
rounded up to a whole step, then passes through with the cloth's local
velocity. There is no lateral flow, pressure, splash or tray collision.
The trim follows the actual front row; there is no animated sag or wet tint.

## Read the measurements

`supplied = attached + free + escaped` in mg. Attached includes water waiting
to drain. **Returned is throughput**, not another stock. A parcel can hit
again. At 480 Hz one did: 25 hits from 24 pulses, 3090.94 mg returned but
only 3000 mg supplied. At 240 Hz the coupled run ended with 34.01 mg attached,
none free and 2965.99 mg escaped. The reported final load is retained mass
times gravity, not a constraint reaction.

[check.silk](check.silk) compares all nodes against the same-rate control,
checks pins and inverse masses, sums stocks each tick and follows a returned
ID for two gravity advances. At picture times it checks free mass against a
`liquid.Frame` and projects displacement into the 432-pixel view. The frame
is a readout, not the simulator. Ledger error is in parts per trillion and
frame error in parts per million.

For timing, run `silk build --backend=direct -O3` then time
`.silk-cache/out/sling check` separately; repeat with `--backend=llvm`.
The check runs 240 Hz, 480 Hz and a fresh 240 Hz replay, with 8, 4 and 8
cloth substeps respectively. On an M1 Max with Silk 11966, peak extra travel
was 5.52 mm at 0.50 s and 5.03 mm at 0.417 s. The initial slack unfolds
differently across rates. Compare *against the matching control*; neither
individual hit times nor the absolute dry trajectories are rate independent.

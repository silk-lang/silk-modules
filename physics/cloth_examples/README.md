# A scarf in the wind, then a sliding curtain

These are two standalone Silk packages. They generate all the geometry and use only public imports. Run the commands from the indicated directories with Silk `13526-b15d44023c9f`. The examples use relative paths to the other packages in this checkout.

The checks and the bake need no screen or GPU. For the window and PNGs, run `sh gpu/prepare.sh` once at the root of `silk-modules` to build Dawn. If you keep that library elsewhere, set `SILK_DAWN` to its absolute path.

## Hang a scarf

From `physics/cloth_examples/scarf`:

```sh
silk run
```

Press Escape to close the window. In [main.silk](scarf/main.silk), `pinCorners(.Top)` holds the two top corners of a 1.6 × 0.45 m scarf. It settles for one second before the breeze starts. Change `scarf.wind` (metres per second) and run again. The window catches up in fixed 1/96 s steps rather than advancing once per redraw.

```sh
silk run -- check
silk run -- picture scarf.png
```

Both stop one second into the breeze. `check` verifies that the scene accepts the updated mesh and the hem blows towards +Z. `picture` writes a PNG without opening a window. The scarf has no recorder or file dependency.

## Slide a curtain and replay it

From `physics/cloth_examples/curtain`, use a new take path for the first run. Choose a fresh PNG filename for each `picture`: the command rejects existing files and links so you cannot accidentally replace the take with a picture.

```sh
silk run -- bake curtain.take
silk run -- check curtain.take
silk run -- picture curtain.take 1025 curtain.png
```

`bake` runs [drape.silk](curtain/drape.silk). A 2.6 × 2.1 m sheet starts in folds. Its top row slides along the rail while the left end stays put. The free bottom row weighs three times its dry mass. Local damping starts at 4 per second to reduce relative motion between neighbours. Higher values don't always give smoother motion; check the folds after changing the grid or wind.

The solver steps at 96 Hz, starting two seconds before frame 0. It records every fourth step from frame 0 through 48 inclusive: 49 samples at 24 fps. Only `bake` runs physics or replaces the take.

Each `picture` starts a fresh process. Give a time in **whole milliseconds from 0 to 2000**. For example, 1025 ms is frame 24.6. In [main.silk](curtain/main.silk), `sampleInto` linearly interpolates into a reusable pose. `pose.sheet(0)` and the live `scarf.sheet()` both borrow positions and carry the grid's cell counts and physical dimensions. `Geometry.sheet` copies them into a mesh before the next simulation step or sample invalidates the view. `updateMesh` keeps the same shape and material.

[check.silk](curtain/check.silk) tracks the hem in order, then seeks to `48, 0, 24, 48` by time and compares against that track. It also checks the moving support and the midpoint between frames 24 and 25. A successful check exits with status 0.

Try `silk run -- picture curtain.take 2001 outside.png` to see a range error. Retry at 2000 without rebaking. If you change the wind, folds, mass or motion, increment `REVISION` in `drape.silk` so the checked open rejects the old take, then run `bake` again. A missing or damaged take also needs an explicit bake. Camera, lighting and colour edits need only another `picture`. A take contains positions for playback, not the state needed to resume a solve.

# A tilted spout in a closed tank

Start with a small preset. Then pour a dyed jet into a rounded tank, save half a second of motion, and inspect or relight it in another process. Everything is generated from dimensions in [tank.silk](tank.silk); no film assets or shader edits are needed.

## First run

Use Silk `11966-ba5700315b13`. From the `silk-modules` root, build the [Dawn library](../../gpu/README.md) once with `sh gpu/prepare.sh` on macOS or Linux. On macOS:

```sh
DAWN="$PWD/build/gpu/libsilk_dawn.dylib"
cd liquid_gpu/example
silk run --target tiny -O3 -- "$DAWN"
```

On Linux, use the `.so` instead. Pass an absolute path. The solver and picture programs each open their own device from this argument. The [tiny program](tiny.silk) reports a memory estimate before opening the device, steps for one second and prints water and dye-weighted volumes in millilitres, peak fill and peak speed. It writes no take or picture.

## Record, inspect and relight

Run these commands from `liquid_gpu/example`. **Use a separate `mktemp -d` directory for each concurrent job.** Both `pour` and `picture` reject an output path that exists at their initial check. That check does not reserve the path. A PNG writer can overwrite a file created later, and [`LiquidBake.finish()` replaces the destination on publication](../../liquid/REPLAY.md#progress-interruption-and-recovery): the last successful rename wins. Never share an output path between writers.

```sh
OUT=$(mktemp -d)
silk run --target pour -O3 -- "$DAWN" "$OUT/blue.take" 70
silk run --target inspect -O3 -- "$OUT/blue.take"
silk run --target picture -O3 -- "$DAWN" "$OUT/blue.take" 270 day  "$OUT/day.png"
silk run --target picture -O3 -- "$DAWN" "$OUT/blue.take" 270 dusk "$OUT/dusk.png"
```

The last argument to [pour](pour.silk) is a whole dye percentage. Try `101` with a fresh path: preflight rejects the concentration before allocating a device or opening the take. Retry with `25` and the **same** path. Inspect the new take: the jet concentration should be near 0.25 instead of 0.70. This is a new simulation input. Changing `day` to `dusk` changes only the light and display tint; both pictures read the original file.

[Inspect](inspect.silk) imports neither `liquid_gpu` nor `gfx3d`. It reads every saved sample, checks that volume grows and no filled cell centre lies outside the shell, then seeks to 270 ms from frames 6 and 7 on independent readers. All fill, concentration and velocity components must match. It probes the falling jet and extracts a CPU surface. A positive X and negative Y velocity indicate the intended tilt.

[Picture](picture.silk) accepts whole milliseconds in the recorded interval, 0–500. The first sample is empty: try 125, 270 or 500 for a visible jet. The picture uses a cutaway **only for display**. The actual collision field has six closed walls. The opaque surface uses a 0.35 fill threshold and the mean dye concentration, `dyeVolume / volume`, to mix colours in linear light. This preview does not trace refraction or show local dye gradients. Thin sheets can break up at this resolution. `gfx3d` exports a 1280 × 720 sRGB PNG from 24 still samples.

## Change the setup

| Input | Tilted example |
| --- | --- |
| Coordinates | Metres, right-handed, Y up, forward −Z. Grid lower corner (−0.08, −0.02, −0.06); 32 × 28 × 24 cells, 5 mm each. |
| Collision | An outer block minus a smaller rounded cavity, centred at (0, 0.05, 0). The cavity spans 120 × 100 × 80 mm; walls are 10 mm thick. Negative means solid, positive means free space. |
| Spout | Centre (−0.035, 0.080, 0) m, velocity (0.42, −0.55, 0) m/s. Width 24 mm along +Z, depth 15 mm. Keep the width axis perpendicular to velocity. |
| Timing | 1,200 fixed steps/s, 50 ticks per stored interval, seed 17. Absolute indices `[0, 13)` at 24 fps include both 0 and 0.5 seconds. |
| Storage | Capacity 16,384 particles; one 430,080-byte CPU frame. The 13-frame take is 5,591,256 bytes. The example refuses takes over 16 MiB. |

To mirror the jet, change `MOUTH.x` to `0.035` and `VELOCITY.x` to `-0.42` in the two constants in [tank.silk](tank.silk). Rebuild the take and the inspection and picture programs together: the file holds the water, not the nozzle or vessel model. If you move the floor, adjust the probe in `fits` too. It checks for a distance of −0.0025 m at `(0, −0.0025, 0)` and positive clearance at the spout before upload.

The source emits a lattice of particles, so changing the nozzle width can change the number of particles in a layer. Recheck `preflight()` after changing the grid or flow. Keep `1 / hz` at or below `maxStepSeconds`, use a multiple of the frame rate, and allow headroom for falling water. `inspectAdapter` checks buffer and compute limits before the example samples any walls. On overflow, reduce the supply or increase capacity, then start again.

`solver.walls` uploads the sampled distances. `solver.frame` creates one owned snapshot; `readInto` reuses it. Each `record` consumes the current values before the next overwrite. The recorder publishes only after `finish`; leaving scope discards unfinished output. `solver.reset` clears the run. Keep the allocator alive until all owners leave scope, and never retain a `cells()` view across a frame edit. The extracted surface owns its geometry independently.

The take records the grid, timing, seed, solver version and `solver.revision(1)`. Increment the caller revision for animation or other changes not represented by the initial configuration and uploaded walls. `LiquidClip.inspect` reads the file as recorded; it does **not** prove that the simulation inputs still match your project. For checked reuse call `LiquidClip.open(heap, path, expectedSpec)` with an independently derived expected spec. A take is not a checkpoint. Rebuild a corrupt or stale take from its source; an old headerless `.water` file cannot supply the required velocity field.

## Reproduce the checks

Build each target with `silk build --target pour --backend=direct -O3`, substituting `tiny`, `inspect` or `picture` as needed. Time the executable, not the compiler: `/usr/bin/time -l .silk-cache/out/pour "$DAWN" "$OUT/direct.take" 70`. Repeat with `--backend=llvm` and a fresh filename. For the CPU check run `env -u SILK_DAWN .silk-cache/out/inspect "$OUT/direct.take"`. Reopen the same take in separate picture processes at 250, 270, 292 and 270 ms. Compare the two 270 ms pictures using the same backend and lighting.

On an M1 Max with macOS 27.0.1 and Dawn/Metal, one run per backend gave:

| Target | Direct / LLVM elapsed | Solver GPU + host buffers |
| --- | --- | --- |
| Tiny, 240 ticks | 0.56 / 0.51 s | 14,426,240 + 1,966,144 bytes |
| Pour, 600 ticks including capture | 0.31 / 0.74 s | 4,677,760 + 757,824 bytes |
| Inspect, 13 frames and fractional seek | 0.06 / 0.27 s | No solver; peak process RSS under 5 MiB |

Buffer estimates exclude the renderer, driver, take and caller-owned frames. At 70% dye both runs supplied 8,280 particles and removed none, measuring 129.375 mL of water and 90.562 mL of dye-equivalent volume. The check allows 1% volume error against the particle count and 0.001 absolute error in the fill-weighted concentration. Both readers matched all 21,504 cells at the seam; repeated direct renders of that seam matched exactly. Neither bit-identical GPU solves nor exact agreement between rendering backends is guaranteed.

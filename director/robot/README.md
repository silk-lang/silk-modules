# Stop the robot, not the shot

A yellow inspection rover brakes under a moving parcel. For half a second
the rover stays on one floor seam, yet the camera keeps tracking right and
the signal light gets brighter. This is a fictional, deliberately timed
gag. It does not stall the Lua runtime, simulate a garbage collector or
reconstruct a particular machine.

## Render the pause

Use a trusted, standard-build PUC Lua 5.5 shared library. Pass its path to
the program, **not** the path to the `lua` executable. These commands use
Silk `13526-b15d44023c9f` and a Homebrew library on Apple silicon. Start in
`silk-modules`; adjust the two library paths for your installation.

```sh
lua_lib=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
sh gpu/prepare.sh
export SILK_DAWN="$PWD/build/gpu/libsilk_dawn.dylib"
cd director/robot
out=$(mktemp -d)
silk run -O3 -- still "$lua_lib" route.lua "$out/stop-"
```

Open `stop-00030.png`. The parcel should be just above the rover. The
terminal also lists three **markers**: `brake` at 1 s, `relay` at 1.25 s
and `release` at 1.5 s. There is no audio playback or audio file. The
scene, lights and camera are built in [factory.silk](factory.silk); the
only input file is [route.lua](route.lua).

For a CPU-only first run, skip the Dawn setup. From `director/robot`, run
`silk run -O3 -- check "$lua_lib" route.lua`. It needs Lua but no GPU,
window or output directory.

## Scrub, shorten the stop and export

```sh
silk run -O3 -- preview "$lua_lib" route.lua "$out/test-"
silk run -O3 -- still "$lua_lib" route.lua "$out/before-" 35
cp route.lua "$out/short.lua"
```

In the copy, change `local pause = 0.5` to `local pause = 0.25`. Then run:

```sh
silk run -O3 -- still "$lua_lib" "$out/short.lua" "$out/after-" 35
silk run -O3 -- render "$lua_lib" "$out/short.lua" "$out/final-"
```

Compare `before-00035.png` and `after-00035.png`. The rover has moved
about 21 cm to the right in the second picture. The camera, overhead parcel
and signal are in the same state. The `relay` and `release` markers now
fall at 1.125 and 1.25 s. To watch the exported frames with an optional
player, use `ffplay -framerate 24 -loop 0 "$out/final-%05d.png"`.

| Mode | Output | Sampling at 24 fps |
| --- | --- | --- |
| `still` | One 960×540 PNG | Frame 0–59, default 30. Eight samples at frame start. |
| `preview` | 60 PNGs at 384×216 | Four midpoint samples over a 180° shutter. |
| `render` | 60 PNGs at 640×360 | Same times as `preview`. |

Each output argument is a **prefix**, not a filename. Keep each `.frame`
receipt with its PNG. The example never overwrites frames. Create the
parent directory first and use a fresh prefix on every run. The shot window
is always `[0, 2.5)` seconds: shorter tracks hold their last pose and longer
tracks are cut at the end of the export.

## How the hold works

This is the rover's entire track in `route.lua`:

```lua
track(function()
  move("porter", 1, {-1, 0, 0}, {0, 0, 0})
  wait(pause)
  move("porter", 1, {0, 0, 0}, {1, 0, 0})
end)
```

Positions are in metres, Y up. Durations are positive seconds. Each
`track` starts at zero. `move` advances its own clock by the duration of
the movement; `wait` advances that clock without adding any motion. The
camera, aim point, parcel, light strength and sound markers have separate
clocks. The rover is a single group with fixed wheel geometry, not a
physics simulation. All movements here use the default linear easing.

[main.silk](main.silk) gives `Director` the caller's allocator and passes
the script text to `reload`. That call runs the Lua coroutines once,
resolves `porter`, `parcel` and `signal` by scene name, and builds a Silk
timeline. The host borrows the timeline for `saveFramesWith`; keep the
director and scene alive without reloading or replacing nodes during the
export. Shutter samples seek that timeline without running Lua. The host
lists the complete marker track once per successful export, including a
single still. Neither sampling nor replaying PNGs fires callbacks.

Use trusted scripts, not arbitrary uploads. The example accepts a regular
file up to 64 KiB with a path up to 96 bytes. Use a short relative path if
needed. It passes default options, including seed zero. See the [script
guide](../SCRIPT.md) for scheduling, bounds and conflicts. Existing
`gfx3d.Timeline` programs do not need Lua or the director package.

## Break and repair a cue

Change the first `"porter"` in the copy to `"portre"`. Try `still` with a
fresh prefix. Expect the script path, line 4 and the missing name. Restore
`"porter"` and reuse the same prefix: a failed compile writes no frames.
If the library cannot open, pass the actual shared library path and check
the [Lua binding requirements](../../lua/README.md).

The `check` command expects the **original** route. [reference.silk](reference.silk)
tries a bad reload in the same process, verifies the previous pose and take
are still usable, then successfully loads a corrected edit. It checks
positions, camera direction and light strength against a separate pure Silk
timeline at six boundaries or landmarks, 128 shuffled times and two passes
over all 240 shutter samples. The tolerance is `2e-5`; marker count, names
and times must match exactly. No script on disk is modified.

To time export without compilation on macOS, run `silk build --backend=direct -O3`
then `/usr/bin/time -l .silk-cache/out/robot render "$lua_lib" route.lua "$out/bench-"`.
Repeat with `--backend=llvm` and a different prefix.

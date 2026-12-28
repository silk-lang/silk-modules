# Direct a curtain without resimulating it

The curtain opens to reveal a gold disc, holds for half a second, then closes in reverse. The camera moves throughout. Only the first command that **bakes** the curtain runs physics. All subsequent commands read the same [sliding curtain](../../physics/cloth_examples/README.md#slide-a-curtain-and-replay-it) take.

## Check the shot without a GPU

From `director/curtain`, use a fresh directory and an explicit path to a trusted stock PUC Lua 5.5 shared library, not the `lua` executable. This example uses the macOS Homebrew path. Replace it if needed.

```sh
out=$(mktemp -d)
lua=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
take="$out/curtain.take"
(cd ../../physics/cloth_examples/curtain && silk run -O3 -- bake "$take")
silk run -O3 -- check "$lua" sweep.lua "$take"
```

Already have the original revision 1 take? Set `take` to its absolute path and skip the bake. Expect `144 camera and curtain seeks match pure Silk` and a successful reload check. `check` tests the **original** [sweep.lua](sweep.lua), not arbitrary edits. It compares the camera and all 1,189 points to a [pure Silk timeline](reference.silk) at 128 shuffled times, eight boundary/hold probes and a repeated four-sample shutter. Limits are 2 µs for source time and 20 µm for position.

## See the hold and reverse

Use the prepared [Dawn library](../../gpu/README.md) for headless rendering. Continue in the same shell:

```sh
dawn="$PWD/../../build/gpu/libsilk_dawn.dylib"
silk run -O3 -- still "$lua" sweep.lua "$take" "$dawn" "$out/hold.png" 1250
silk run -O3 -- sequence "$lua" sweep.lua "$take" "$dawn" "$out/view-"
```

Open `hold.png` or play `view-0.png` through `view-59.png` in **numeric order at 24 fps**. For example, with FFmpeg tools installed: `ffplay -framerate 24 "$out/view-%d.png"`. The disc is visible during frames 24–35. Watch the rail change perspective while the cloth is frozen.

| Input or output | Convention |
| --- | --- |
| `still` | Whole **presentation milliseconds**, 0–2500 for this script, inclusive. 960×720, eight samples at one instant. |
| `sequence` | Exactly 2.5 s, 60 frames at 576×432. Four midpoint samples over the first half of each frame (180° shutter). |
| Camera | Right-handed, Y up, metres. A 39 mm lens moves from x = 0.55 to −0.55, aiming at (−0.1, 0, 0). |
| Take | One 40×28-cell, 2.6×2.1 m sheet, frames 0–48 at 24 fps, 96 Hz simulation, 192 preroll ticks, no smoothing. |

## Change the timing in Lua

Copy `sweep.lua` to `slower.lua`. Replace **only the first track** with this one. Each `remap` takes a clip name, a presentation duration, then two source timestamps, all times in seconds. The other tracks keep their original clocks.

```lua
track(function()
  remap("drape", 1.5, 0, 2)
  remap("drape", 0.5, 2, 2)
  remap("drape", 0.5, 2, 0)
end)
```

```sh
silk run -O3 -- still "$lua" sweep.lua "$take" "$dawn" "$out/original.png" 750
silk run -O3 -- still "$lua" slower.lua "$take" "$dawn" "$out/slower.png" 750
```

At 750 ms, the original samples source time 1.5 s, the edit 1 s. The camera is identical. The new hold starts at 1.5 s and the last half-second plays backwards at 4×. To see it in motion, use `sequence` with `slower.lua` and a new prefix. A reverse is playback of stored poses, not a backwards simulation.

## How the host works

[main.silk](main.silk) opens the take and binds the exact, inclusive source interval before loading the script. The direction calls inside a `Result<…, d.Error>` host with `import director as d` are:

```silk
var show = d.Director.new(heap)
try show.bindClip("drape", 0, 2)
try show.reload(&scene, library, "sweep.lua", source, {})
var seconds = try show.sourceTime("drape", 1.25)
try show.seek(&mut scene, 1.25)
```

`seconds` is 2 here. `seek` poses the camera; the host passes the mapped time separately to [ClothClip.sampleInto](../../cloth_bake/README.md). `drape` names a clock, not a scene node or file path. `show` owns the compiled cues. Lua runs once per reload, not on seeks or shutter samples. Use trusted scripts only: [the script limits](../SCRIPT.md) are not a sandbox. The example accepts a regular file up to 64 KiB with a source basename up to 96 bytes.

For motion, the host computes 240 source times before borrowing `show.timeline(&scene)`. [stage.silk](stage.silk) interpolates world positions into one reusable pose and copies each borrowed sheet into a mesh before resampling. [render.silk](render.silk) updates that mesh and captures the camera at the matching presentation time for **each** shutter sample. It averages the four linear HDR images and applies `Develop.filmic()` once for sRGB PNG output. A single mesh update per output frame would blur only the camera. Finish the borrowed timeline before reloading or changing scene bindings. The clip, pose, renderer and director drop at scope exit.

## Diagnose and retry

- Change `"drape"` to `"drapes"` on line 2. `still` reports the script, line and unknown clip. Restore the name and retry. Source times outside `[0, 2]` are rejected too. [check.silk](check.silk) tests both failed reloads in one process, verifies the old hold and camera, then loads a valid 1× remap. CLI invocations themselves start fresh.
- If the take is stale, missing or damaged, restore it or bake a fresh original. Camera, timing and material edits need no new bake. A script without a `drape` remap has no clock to sample.
- For library failures, pass the actual shared library paths on the command line. `check` needs Lua but no Dawn. A missing output parent must be created first.
- Existing outputs, including links, fail an initial path check. This is **not a reservation**. Use a separate `mktemp -d` per job, never concurrent writers. A failed sequence may leave individual PNGs; retry with a new prefix. There are no resume receipts or audio files.

To measure, run `silk build --backend=direct -O3` here and replace `silk run -O3 --` in each curtain playback command with `/usr/bin/time -l .silk-cache/out/curtain`. Repeat with `--backend=llvm` and fresh output names. On an M1 Max with Metal, Silk 11966 and Lua 5.5.0, the direct/LLVM runs took 0.08/0.23 s for `check`, 0.71/0.83 s for the still and 5.55/5.36 s for the sequence. The 60 PNGs used 24,740,795 bytes; peak render RSS was under 184 MiB. These measurements exclude compilation and the one-time bake.

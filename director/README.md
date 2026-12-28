# Direct a scene with Lua

Edit a script to change the timing of a shot. `Director.reload` runs it once,
checks the cues against your scene and builds a `gfx3d.Timeline`. Seeking,
sampling the shutter and rendering don't run Lua. Existing Silk timelines and
ordinary `gfx3d` scenes need neither this package nor a Lua installation.

## Try a shot

Use a trusted, default-ABI [PUC Lua 5.5 shared library](../lua/README.md),
not the `lua` command or LuaJIT. Pass its path explicitly. From `director`,
with Silk on `PATH`, run this headless check (adjust the library path):

```sh
cd robot
lua=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
silk run -O3 -- check "$lua" route.lua
```

The example builds its own scene, checks the original cues against pure Silk
and exercises a failed reload. No window, GPU or audio device is needed for
`check`. Follow [the robot example](robot/README.md) to render a preview,
change `pause` in `route.lua` and render again under a fresh prefix. Only
the cart pauses; the camera, lamp and other object have independent tracks.

## Use your own scene

In a sibling package next to `director`, add these entries to `silk.toml`:

```toml
[dependencies]
director = { path = "../director" }
gfx3d = { path = "../gfx3d" }
```

Name a node with `.name(...)`. Pass the **contents** of your Lua script,
plus a short filename for diagnostics. This example moves a group from −1 m
to +3 m along local X. Half a second into the two-second move it is at 0 m.

```silk
import director as d
import gfx3d as g
import std.mem { AllocRef }

fn cue(heap: AllocRef, library: str) -> Result<bool, d.Error> {
  var scene = g.Scene.new(heap)
  var cart = scene.group().name("porter").node
  var show = d.Director.new(heap)
  var source = "track(function() move('porter', 2, {-1,0,0}, {3,0,0}) end)"
  try show.reload(&scene, library, "route.lua", source, {})
  try show.seek(&mut scene, 0.5)
  return .Ok(scene.local(cart).translation.x == 0.0)
}
```

See [the script reference](SCRIPT.md) for coroutine ordering, commands,
easing and limits. The host supplies trusted **text**, not bytecode. The
restricted libraries and resource limits help catch mistakes; they are not
a sandbox. Never load an untrusted shared library or script.

## Retime a bake without touching physics

Declare the **inclusive** first and last valid source times in seconds.
Source times can be negative for a bake with pre-roll; shot times cannot.
The clip name is independent of scene names. The script below plays two
seconds of cloth in one second, holds half a second, then reverses. The
camera moves continuously. Add this function after `cue`:

```silk
fn sweep(heap: AllocRef, library: str) -> Result<f32, d.Error> {
  var scene = g.Scene.new(heap)
  var show = d.Director.new(heap)
  try show.bindClip("drape", 0, 2)
  var source = "track(function()\n"
    "  remap('drape', 1, 0, 2)\n"
    "  wait(.5); remap('drape', 1, 2, 0)\n"
    "end)\n"
    "track(function() camera(2.5, {0,1,4}, {2,1,4}) end)\n"
    "track(function() wait(1); sound('latch') end)"
  try show.reload(&scene, library, "sweep.lua", source, { .seed = 17 })
  var seconds = try show.sourceTime("drape", 1.75)
  var timeline = try show.timeline(&scene)
  timeline.seek(&mut scene, 1.75)
  return .Ok(seconds)
}
```

At shot time 1.75 s, read source time 1.5 s. `bindClip` copies only a name
and bounds. Your host still owns and samples the actual clip. For
`cloth_bake`, use `spec.time(spec.first)` through `spec.time(spec.end - 1)`,
not the exclusive end. Source times use `f32`; if converting a rounded
endpoint back to `f64`, use `clip.clampInto` to stay inside the exact bounds.
`sourceTime` holds the first value before a cue starts and the last value
through gaps and after the final cue. A bound name with no remap is an error.

For moving geometry, evaluate `sourceTime` at **each** shutter sample. Update
the mesh from the corresponding pose, capture that instant with a sharp
shutter, average the scene-linear images, then develop once. See the
[curtain example](curtain/README.md). Borrowing the timeline alone won't
replace meshes or advance a simulation.

## Seek, inspect and export

- Use `show.seek(&mut scene, seconds)` for an absolute pose. Time is a finite,
  nonnegative `f32` in seconds. Earlier and later samples hold the endpoints.
  Local translations and world-space camera points use metres, Y up, −Z
  forward. A light cue controls `gfx3d` strength, not exposure.
- `show.duration()` includes waits, markers and remaps. The borrowed
  timeline's duration only covers scene animation. Use the show's duration
  to choose the half-open frame range for [export](../gfx3d/FILM.md).
- Read `show.soundCount()` and `show.sound(index)` in order, starting at
  zero. Each `.Some(marker)` is a copy with `time`, `line` and `name()`;
  `.None` means out of range. The host decides whether to play anything.
  When playing forward, dispatch once per interval `[start, end)`, never
  from a seek, preview redraw or shutter callback.
- Obtain `var timeline = try show.timeline(&scene)` just before passing
  `timeline` to `Renderer.capture` or `g.saveFramesWith`. It borrows the
  compiled timeline **mutably** for seeking, not for adding clips. Don't
  rename, remove or replace bound nodes, switch scenes or reload while
  using it. Reacquire it after an edit. If resuming an export, change your
  revision when the script, seed, scene or external inputs change.

Each scene name used in a script must match exactly one live node. A move
can target a group, mesh or light; a light cue needs a light node, even at
zero strength. The adapter checks names, types, scene identity and node
generations before a direct seek or timeline borrow. Duplicate names,
renames and removed or replaced nodes require correction and a new reload.
Validation scans scene slots per distinct target and channel. For many
samples of a stable scene, borrow the timeline once. Only scripted channels
are written; a new script omitting a channel doesn't restore its old pose.
Set omitted properties on the host if needed. Use native Silk for relative
turns, material animation and other channels outside the script vocabulary.

## Reload safely

`Director.new(heap)` starts empty. Call `reload` again on the same director
after editing your source. Lua runs in a fresh state. The adapter builds the
replacement separately, checks clip bounds and scene bindings, and checks
`Timeline.failed()` before switching. Success doesn't pose the scene until
the next seek. Failure leaves both the scene and the previous take intact.
If the scene itself has changed, an old take can still fail its binding check.

| Problem | Recovery |
| --- | --- |
| Syntax error, unknown name or overlap | Report your filename, `issue.line` (0 if unavailable), `issue.target()` when nonempty, and `issue.message()`. Fix the script or the named node, then reload. |
| Missing or incompatible Lua | Supply a trusted PUC Lua 5.5 library with the standard 64-bit integer and double types. The loader does not search for an alternative runtime. |
| Unknown clip or out-of-range remap | Call `bindClip` once per name before reload and keep both source endpoints inside its bounds. Use a new director to change a binding. |
| Cancellation or resource limit | Pass `Options.progress = .Some(callback)` where `fn callback(steps: u32) -> bool` returns false to stop compilation. Shorten the script or adjust the limits, then retry. |
| Scene error or allocation failure | Inspect `scene.problem()`. Rebuild an unhealthy scene or provide more memory. A replacement temporarily coexists with the old take. |

`Options` defaults to seed 0, 8 MiB of Lua memory and approximately five
million Lua instructions. Zero `bytes` or `instructions` selects the default.
Progress runs synchronously, not during seeks; don't mutate the director or
scene from it. Inputs are borrowed only during `reload`. Compiled tracks,
bindings and markers are owned by the director, using the supplied allocator.
Keep that allocator alive and stable until the director goes out of scope.
Use an allocator that reclaims individual blocks for repeated live reloads.
The Lua state and library handle are released after each compilation. Strings
from a copied marker or error borrow that value; keep it alive while reading.

## Verify and measure

From `director`, set `SILK_LUA` for tests only. Without it, tests that require
Lua report a skip. An explicitly broken path fails the real-runtime checks.

```sh
export SILK_LUA=/opt/homebrew/opt/lua/lib/liblua.5.5.dylib
for backend in direct llvm; do
  silk test --backend="$backend" -O3 -- --no-cache
  DIRECTOR_BENCH=1 /usr/bin/time -l .silk-cache/out/director --no-cache --filter=adapter_tests
done
```

On an Apple M1 Max, macOS arm64, Silk 11966 and Lua 5.5.0, 100 moves on one
node took about 1.2 ms to load, 50 loads about 56 ms and 1,000 shuffled
seeks under 2 ms (direct and LLVM, warm executable). The adapter tests used
under 6 MiB peak RSS. The measured allocator peaked at 201,088 bytes,
retained 92,864 bytes per active take and returned to zero at scope exit.
Seeking needed no new allocations. These checks don't render or write frames.
Use `-v` instead of `-l` for GNU `time`.

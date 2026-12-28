# Direct a scene in Lua

Use a [Director](README.md) when a shot's timing should be editable without
rebuilding the scene. The host supplies **trusted Lua 5.5 source**, a filename
for diagnostics and the shared library path. Each `reload` runs the whole script
once in a fresh Lua state. It keeps the compiled take, not the VM. Scrubbing,
rendering multiple shutter samples and inspecting markers never run Lua.

## Pause one track

Name a scene node `cart` and a light `lamp` in Silk. Use this as the source
of `route.lua`. The cart stops from 1 to 1.5 seconds. The camera, its aim
and the light keep moving through the pause.

```lua
local pause = .5
local duration = 2 + pause

track(function()
  move('cart', 1, {-1,0,0}, {0,0,0})
  sound('stop')
  wait(pause)
  sound('start')
  move('cart', 1, {0,0,0}, {1,0,0}, 'inOut')
end)

track(function() camera(duration, {-1,1,4}, {1,1,4}) end)
track(function() target(duration, {-1,0,0}, {1,0,0}) end)
track(function() light('lamp', duration, 1, 3, 'sine') end)
```

Change `pause` to `.75` and reload. The `start` marker moves to 1.75 s and
the take lasts 2.75 s. `sound` only records a name, time and line for
`show.sound(index)`; it never plays audio or triggers a callback.

## Retime an existing clip

Call `try show.bindClip("drape", 0, 2)` **before** reload. Append the following
track or run it as its own script. It plays two seconds in one, holds for half
a second and reverses. Use `try show.sourceTime("drape", seconds)` to get the
source timestamp, then sample the original bake. No physics runs here.

```lua
track(function()
  remap('drape', 1, 0, 2)
  remap('drape', .5, 2, 2)
  remap('drape', 1, 2, 0)
end)
```

Source seconds can be negative if the bound clip starts before zero. Check
the bounds against the actual bake. `sourceTime` returns `f32`; widening to
`f64` cannot restore an exact fractional endpoint such as 119/24. For a bake
with an already verified interval use its `clampInto` to absorb endpoint
roundoff, not to conceal a mismatched take. See the [curtain](curtain/README.md).

## Commands

`track(function() ... end)` registers a Lua coroutine. Finish registration
before the script returns. Put every command **inside** a track, not at the
top level. Ordinary loops, conditionals and helper functions work. Don't tail
call a command (`return move(...)`); Lua can drop the source frame it needs
for diagnostics. Don't nest `track` or use the reserved `__direct` global.

| Command | Meaning |
| --- | --- |
| `wait(seconds)` | Advance only this track. |
| `move(name, seconds, from, to [, ease])` | Absolute translation in the node's **parent** space, metres. |
| `camera(seconds, from, to [, ease])` | Camera position in world metres. |
| `target(seconds, from, to [, ease])` | World point the camera looks at, metres. Keep it distinct from the eye. |
| `light(name, seconds, from, to [, ease])` | Nonnegative strength in the named light's own intensity units. |
| `remap(name, seconds, from, to [, ease])` | Source seconds within the named clip's inclusive interval. |
| `sound(name)` | Instantaneous marker; does not advance time. |

Positions are three-number Lua arrays `{x,y,z}`, right-handed, +Y up, −Z
forward. Strength and source times are numbers. Use finite endpoints of
magnitude at most `1e9` representable without underflow to zero in `f32`.
Names are case-sensitive, 1–63 printable ASCII bytes. A node name must
resolve uniquely. Clip names use a separate registry. Marker names may repeat.

Easing is a string: `linear` (default), `in` (cubic), `out` (cubic),
`inOut` (cubic), `sine` (in and out), or `hold` (jump at the end). To freeze
at a value without a jump, give identical endpoints or leave a gap.

## Scheduling rules

- Every track starts at zero. Except for `sound`, each command advances its
  track by the given positive duration. The take ends at the furthest track
  cursor, including trailing waits. Use `show.duration()`; the graphics
  timeline alone doesn't include markers, remaps or waits.
- A command yields to the scheduler. The next coroutine to resume is the one
  at the earliest time, then the earliest registered track. At a tie that
  track's consecutive markers stay in source execution order. Tracks use
  double-precision sums, compared and published as `f32` seconds to match
  `gfx3d.Timeline`. A positive duration that disappears when rounded fails.
- Two moves on one node, two light changes on one light, two remaps of one
  clip, two camera positions or two aim points must not overlap. Touching
  endpoints are legal: the next cue takes over at its start. Moving a light
  and changing its strength at once is fine. Before the first cue the channel
  holds its first `from`; in gaps and after the last cue it holds the last
  `to`. Explicit discontinuities are cuts, not implicit blends.
- `math.random()` uses the reload seed (default 0). Use numeric loops or
  `ipairs` for reproducible iteration. Don't rely on hash traversal order,
  address strings, or identical math results across Lua builds. The script
  cannot reseed, open files, import modules, catch budget errors or manage
  the scheduler's coroutines. This is **not** an untrusted-code sandbox.

## Limits and recovery

The source is at most 64 KiB; supply a diagnostic name of 1–96 bytes without
controls. Register at most 64 tracks, issue at most 4,096 commands **including
waits**, and emit at least one cue or marker. The presentation clock is
0–3,600 seconds. A marker-only take can have zero duration.

`Options` uses `seed: u32`, `bytes: usize`, `instructions: u32` and optional
`progress: Option<*fn(u32) -> bool>`. Zero limits select the defaults of 8 MiB
of Lua allocations and approximately 5 million Lua instructions. Explicit
limits are 64 KiB–64 MiB and 1,000–100 million instructions. The host polls
at entry and approximately every 1,000 VM instructions including inside
tracks. Each track creation also charges 1,000 instructions and polls once.
Return `false` to cancel; don't reenter the director. Counts are
estimates, not deadlines or a bound on native library calls. The caller's
allocator also covers the compiled cues, timeline and temporary new take
while the previous one remains usable.

On error, display the filename you passed, `issue.line`, `issue.target()`
and `issue.message()`. Line zero means no script location was available.
The target and message are borrowed from the error and shortened with `...`
when longer than 63 and 255 bytes respectively. Fix the indicated line or
binding and reload; a failed compile does not replace the last valid take.
Use the [robot](robot/README.md) to try a bad edit and recovery.

To measure compilation with `SILK_LUA` set to an absolute shared library path,
run `DIRECTOR_BENCH=1 silk test --backend=direct -O3 -- --no-cache --filter=schedule_tests`
here. The 100-cue test reports wall time and the caller allocator's peak and
retained bytes, not the whole process or renderer. Repeat with `--backend=llvm`.

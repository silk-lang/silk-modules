# physics

Solid things that fall, collide, hang together, float, tear and drive. For games, and for animation, tools, robots and data that should move by itself. It draws nothing and depends only on [gfx_math](../gfx_math/), so it works with [gfx3d](../gfx3d/) or any other renderer, or with none.

![Three moments: a wrecking ball, a car and a sheet](pictures/showcase.jpg)

```silk
import physics as p

var world = p.World.new(alloc)
_ = world.add(p.Body.fixed(p.Shape.plane()))
var ball = world.add(p.Body.dynamic(p.Shape.sphere(0.5)).at(0.0, 8.0, 0.0).bounce(0.7))

// Every frame, with the seconds since the last one:
_ = world.advance(dt)
var t = world.transform(ball)  // Smooth at any frame rate. Give it to your renderer.
```

[example/main.silk](example/main.silk) is a whole program without graphics. [showcase/main.silk](showcase/main.silk) made the pictures above, and [silks/](silks/) films cloth.

## Rules that never change

- Metres, kilograms, seconds and radians. Right-handed, Y up, forward is -Z.
- Shapes take full sizes and stand on their centre. `Shape.box(2.0, 1.0, 4.0)` is 2 metres wide.
- Bodies, joints and shapes are plain values made with a chain of words. The world gives back small ids.
- Nothing here returns an error to handle. A stale id does nothing and reads as zero. Broken numbers are refused with an id that is not `valid()`. If memory runs out, the world stops and `world.failed()` is true.
- The same calls give the same result to the last bit, with any number of threads. Different processors or compiler settings can differ.

## For agents: from a prompt to something that feels right

1. Add a **ground** first: `Body.fixed(Shape.plane())`.
2. Use **real sizes and weights**. A crate is about half a metre. Leave the weight to `density` (wood 600, water 1000, stone 2500, steel 7800) and use `weighing` only for things that you know.
3. Anything that moves is `dynamic`. Anything that you animate yourself is `kinematic` and follows `moveTo`. Never `teleport` something every frame, because then it has no speed and doesn't push.
4. Heavy things on light things and tiny things under big ones look wrong in every engine. Stay within 1 to 100.
5. Use the **ready-made parts**: `Character` for people, `Vehicle.car` for cars, `Ragdoll.person`, `Soft.cloth`, `Water.sea`. They already handle the hard cases.
6. Steps of characters, cars, cloth, water and wind come **before** `world.step`, all with the same `dt`, usually `1.0 / 60.0`.
7. When something looks odd, **draw it**: `world.debugLines(DebugOptions.all(), &mut lines)`.

## Bodies

```silk
var crate = world.add(p.Body.dynamic(p.Shape.cube(0.5)).at(0.0, 2.0, 0.0).density(600.0).friction(0.6).tagged(42))
```

| Words | What they do |
| --- | --- |
| `Body.dynamic`, `fixed`, `kinematic`, `empty` | Moves by itself, never moves, follows you, has no shape yet |
| `at(x, y, z)`, `placed(position, rotation)`, `turned(axis, angle)`, `moving(x, y, z)`, `spinning(x, y, z)` | Where and how fast it starts |
| `density`, `weighing(kg)`, `friction`, `bounce`, `rolling(resistance)`, `damped(drag, spinDrag)`, `floating(gravity)` | How it behaves. `floating(0.0)` ignores gravity |
| `upright()`, `flat()`, `locked(LOCK_X \| LOCK_TURN_Y)` | Which ways it can move. `flat` is for 2D games |
| `belt(x, y, z)` | Its surface carries things along |
| `sensor()` | Notices things and lets them through |
| `layers(layer, mask)`, `group(n)` | Who meets whom. Bodies with the same negative group never touch |
| `bullet()` | Small and very fast, also hits moving things. Fixed things always stop fast bodies |
| `sleeping()`, `alwaysAwake()`, `tagged(u64)`, `material(u32)` | The tag and the material come back in hits and events |

**Shapes**: `sphere box cube capsule cylinder cone plane`, and `.rounded(radius)` for soft edges. Bigger ones are stored in the world and can be used many times: `world.hull(points)`, `world.mesh(points, triangles)` for fixed scenery and `world.heights(values, columns, width, depth)` for terrain. `meshWith` and `heightsWith` give each triangle a material. Put several on one body with `world.attach(body, Collider.of(shape).at(x, y, z))`.

**Change them** any time: `setVelocity setSpin push pushAt twist kick kickAt spinKick teleport moveTo setMotion setMass setCenter setShape setLayers setLocks setDrag setFloat enable wake remove explode`. A `push` is a force in newtons and lasts one step. A `kick` is an impulse and acts at once.

**Ask them**: `transform transformAt position rotation center velocity spin velocityAt mass motion tag isAwake isEnabled exists count`.

## Time

`world.advance(seconds)` keeps a steady clock of 60 steps per second, which `setRate` changes, and `transform` blends between steps. If you have your own clock, call `world.step(dt)` and blend with `world.transformAt(id, alpha)`.

`world.moved()` lists the bodies that moved. Resting bodies fall asleep and cost nothing, so a scene can hold many thousands.

## Joints

```silk
var door = world.add(p.Body.dynamic(p.Shape.box(1.0, 2.0, 0.05)).at(0.5, 1.0, 0.0))
var hinge = world.hang(door, p.Joint.hinge({ 0.0, 1.0, 0.0 }, { 0.0, 1.0, 0.0 }).limits(-1.5, 1.5).springTo(0.0, 1.0, 0.7))
```

`world.join(a, b, joint)` holds two bodies together and `world.hang(body, joint)` ties one to the world. Points and axes are in the world, as the bodies stand when you join them.

| Joint | For |
| --- | --- |
| `fixed()` | Welding, and `breaksAt(newtons, newtonMetres)` for things that snap |
| `ball(at)`, `cone(at, axis, angle)` | Chains, shoulders, tow bars |
| `hinge(at, axis)` | Doors, flaps, motors |
| `slider(axis)`, `cylinder(at, axis)` | Lifts, drawers, pistons |
| `rod(a, b)`, `rope(a, b)`, `spring(a, b, hertz, damping)` | Fixed, longest or springy distance |
| `wheel(at, axle, up)` | Wheels that are real bodies |
| `grab(point, force)` | Dragging with a mouse or a hand. Move it with `setAnchor` |
| `sixAxis(at, lo, hi)` | Everything else |

Add `limits twist motor(speed, force) springTo(target, hertz, damping) posed(hertz, damping, torque) stiff(torque) soft(hertz, damping) breaksAt colliding tagged`. Change them later with `setMotor setTarget setLimits aimJoint setAnchor enableJoint`, and read `jointAngle jointOffset jointForce jointTorque`.

Chains, cranes and ragdolls are solved exactly, not by repetition. A chain of 20 links that weigh 4.5 kg each holds 5 tonnes and stretches by less than a tenth of a percent.

## What happened

```silk
var events = world.events()
for (var i: usize = 0; i < events.len; i++) {
  var e = &events[i]
  if (e.kind == .Hit && e.has(crate)) playCrash(e.point, e.impulse, e.materialB)
}
```

`Began` and `Ended` touching, `Hit` for hard impacts with place, speed and impulse, `Entered` and `Left` a sensor (always `a`), and `Broke` for joints. The list is about the last `step` or `advance`.

## Asking the world

```silk
if let .Some(hit) = world.raycast(from, direction, 100.0, p.Filter.all().except(me)) {
  world.kickAt(hit.body, direction.scale(5.0), hit.point)
}
```

`raycast raycastAll shapecast` look along a direction, `touching nearby closest` around a place, and `contacts(id, &mut list)` at what a body touches now. A `Hit` has `body collider tag point normal distance material triangle`. Filters: `on(mask) except(body) withSensors() fixedOnly() movingOnly()`.

## People

```silk
var hero = p.Character.spawn(&mut world, { 0.0, 0.0, 0.0 })
// Every step, before world.step:
if (jump && hero.airTime < 0.1) hero.jump(5.0)
hero.walk(&mut world, { 3.0, 0.0, 0.0 }, dt)
camera.follow(hero.feet)
```

It climbs steps up to `stepHeight`, stands on slopes up to `maxSlope`, slides along walls, rides lifts and turning platforms, pushes loose things and can be pushed out of the way. `resize` crouches and refuses to stand up under a table. Read `grounded groundNormal ground groundMaterial velocity`.

`Ragdoll.person(alloc, &mut world, feet, height)` makes a body of 13 bones, and `Ragdoll.new` takes your own. `animate` carries it along with an animation, `release` lets it fall with the speed it had, and `setStrength` with `aim` gives it muscles that try to keep a pose. `transform(&world, i)` is the skinning transform of a bone.

## Cars

```silk
var car = p.Vehicle.car(alloc, &mut world, { 0.0, 1.0, 0.0 })
car.driving = p.Driving { throttle, brake, steer, handbrake }
car.update(&mut world, dt)               // before world.step
var wheel = car.wheel(&world, 0)         // draw it here, axle along X
```

Springs and dampers, tyres that slide and lock, an engine with a torque curve and automatic gears, a differential, anti-roll bars, downforce and assists. Build others with `Vehicle.new(alloc, body, Engine.truck())` and `addWheel(Wheel.at(x, y, z, radius).steering(0.6).driven(1.0))`. `rpm`, `gear` and each wheel's `slip`, `load` and `material` are there for sound and smoke.

## Cloth, ropes and jelly

Start with the [live scarf and sliding curtain](cloth_examples/README.md). The scarf needs no recorder. The curtain uses the same sheet view for a live simulation and a reopened take. With `physics` imported as `p`, `Transform` and `Vec3` from `gfx_math`, and a world and allocator:

```silk
var scarf = p.Soft.cloth(alloc, Transform.identity(), 1.6, 0.45, 24, 8)
if (scarf.failed() || !scarf.pinCorners(.Top)) return 1
scarf.wind = Vec3.new(0.4, 0, 1)
scarf.step(&mut world, dt)
if (scarf.failed()) return 1
var view = scarf.sheet()
```

### Choose and move points

`Soft.cloth` starts upright, facing +Z, centred at the transform, at 0.2 kg/m². Give positive sizes in metres. `columns` and `rows` count **cells**. The scarf has 25 × 9 points. `scarf.grid()` copies the cell counts; `grid.count()` gives the point count. A zero input count still means one cell for compatibility. The index limits are 16,777,215 cells per axis and 715,827,882 cells overall, not a memory budget. Keep grids small enough for the points, triangles, links and solver workspace to fit.

- `grid.at(column, row)` starts at `(0, 0)` in the top left and ends at `(columns, rows)`. Rows run down the original sheet, even after it rotates.
- `grid.edge(.Top, offset)` and `.Bottom` go left to right; `.Left` and `.Right` go top to bottom. `pinCorners(side)` holds both ends; `pinEdge(side)` holds the whole edge.
- `grid.nearest(across, down)` maps fractions in `[0, 1]` to the nearest point, rounding ties towards the larger index. All three selectors return `Option<u32>`: invalid inputs give `.None` before rounding. Pass the index to `pin`, `place`, `tie` or `free`.

```silk
var grid = scarf.grid()
if let .Some(index) = grid.edge(.Top, 0) {
  scarf.place(index, Vec3.new(-0.65, 0.225, 0))
}
```

`place` sets a world-space position, not a velocity or a new rest shape. Move a pinned point before each step. Use `tie` to follow a moving body with its velocity. `isPinned(index)` reports a **zero inverse mass now** (also a fixed or kinematic tie once prepared), not membership in the tie list. A dynamic tie can have nonzero inverse mass. Out-of-range indices return false.

`sheet()` returns a `p.SheetView` with the original `width`, `height`, `columns`, `rows` and a borrowed, read-only slice of world-space `positions` in row-major order. `view.grid()` works on live and replay views. Consume or copy positions before mutating, stepping or dropping the owner. A failed soft body, a non-cloth object or a sheet already stepped with tearing enabled has an empty view and no selectable grid. Disabling tearing later cannot reconstruct an intact sheet. Use the existing `points` and `triangles` to draw a torn mesh.

[Cloth recording](../cloth_bake/README.md) requires a fixed grid with `tearAt = 0` throughout. If recording rejects a sheet after a tearing step, discard the unfinished take, recreate the cloth with tearing off, reapply its setup and restart from preroll. Don't resume from the rejected frame: the new simulation needs its earlier motion.

### Gather a curtain and weight its hem

Set the starting positions, edit the rest lengths **once**, then move the supports during the simulation:

```silk
var curtain = p.Soft.cloth(alloc, Transform.identity(), 2, 2, 40, 40)
if (curtain.failed()) return 1
if (!curtain.placeGrid(|point: p.ClothPoint| {
  var ridge = point.column % 2 == 0 ? 0.0f : 0.03f
  return Vec3.new(1.6f * (point.across - 0.5f), 1.0f - 2.0f * point.down, ridge)
})) return 1
if (!curtain.gather(|from: p.ClothPoint, to: p.ClothPoint| {
  var top = from.row == 0 && to.row == 0
  var scale = from.row == to.row ? 1.0f : 1.002f
  return p.RestEdit { .blend = top ? 1.0f : 0.0f, .scale = scale }
})) return 1
if (!curtain.pinEdge(.Top)) return 1
if (!curtain.massProfile(|point: p.ClothPoint| point.down == 1.0f ? 3.0f : 1.0f)) return 1
curtain.localDamping = 4.0f
```

`ClothPoint` gives `index`, `column`, `row` and normalized `across`, `down`. Callbacks run synchronously; they are not retained. Return finite world positions from `placeGrid`. It moves **all** points, including held ones, without resetting velocities.

`gather` visits each stretch and bend connection, including diagonals. It multiplies the existing rest length by a positive `scale`, then blends it towards the distance between the two placed points. `blend` must be in `[0, 1]`: 1 adopts the placed distance, 0 keeps the scaled length. Use `{ .blend = 0, .scale = 1 }` to leave a connection alone. The result must be finite and positive. Repeating a partial blend or scale compounds it. This edits distance constraints only, not the `firm` shape target or self-collision reference positions. Don't depend on visit order.

`massProfile` replaces each free point's mass with its **dry mass × positive factor**. Total mass changes; there is no normalization. Applying the same profile twice has the same effect as applying it once. A factor of 1 restores that point. The first profile snapshots the current distribution. `weigh(kg)` starts a new uniform dry distribution, and `free(index, kg)` gives that point a new dry mass. Pins and body ties are skipped. Use these calls rather than mixing profiles with raw changes to `weights`.

Grid edits return `false` without partially applying a bad profile. Check the grid, finite values, scales and blend range, correct the callback and retry. If `failed()` is true instead, stop and recreate the sheet with valid dimensions and sufficient storage. The sheet owns its buffers; keep its allocator alive until drop. Recreate it to restart from rest. Placement and mass edits take linear time; the dry snapshot retains one `f32` per point. Gathering costs linear time and a temporary `f32` per connection. No graphics or file access is involved.

### Calm local vibration

`localDamping` is a rate in s⁻¹ for intact cloth, **off by default**. Try 4, then check the unfiltered motion at your actual step size. Zero, negative and nonfinite values do nothing. Once per outer step, each horizontal or vertical neighbour pair exchanges a fraction `-expm1(-8 × rate × dt) / 8` of its relative velocity. The lighter point takes that fraction; the heavier takes proportionally less. The exchange uses one velocity snapshot, preserves free-pair momentum, leaves fixed points alone and cannot slow uniform translation. Each point has at most four neighbours and receives at most half its velocity from them. It reuses solver scratch and costs linear time. `drag` still slows the whole sheet, `air` interacts with wind and `damping` controls stretching.

In the [gust regression](src/cloth_tests.silk), a 10 × 16 sheet hangs by its top edge in a 0.25 s gust, then still air. We measured the RMS change between successive raw accelerations at the middle and hem over seconds 0.5–3, the first hem peak and the time between downward zero crossings. At 60 Hz, 4/s lowered jitter from 1.72 to 0.82 m/s²; at 96 Hz, from 25.84 to 3.31 m/s². Peak displacement and period changed by less than 4% in both cases. These figures held with self-collision on and off; this upright sheet did not fold onto itself. **More is not always smoother**: 12/s gave 0.68 at 60 Hz but 33.38 at 96 Hz. Compare rates at a fixed solver step, not at playback frame rate.

### Other soft bodies

`Soft.rope(from, to, pieces, mass)`, `Soft.ball` and `Soft.mesh` work the same way. The fields are `stretch stiff firm pressure tearAt thickness friction drag damping gravity wind gusts selfCollide substeps mask`. `tie` holds a point to a body, which feels the pull. They push bodies and are pushed by them.

```silk
p.Soft.stepAll(softs.asMutSlice(), &mut world, dt)       // Instead of step: they also collide with each other.
skirt.selfCollide = true                                 // And with itself.
scarf.blow(dt, |at: Vec3| Vec3.new(-at.z, 1.0, at.x))    // Air that turns, before each step. Metres per second.
scarf.weigh(0.05)                                        // Kilograms. Silk has 60 to 120 grams per square metre.
```

Still air slows a falling sheet too. `air` is its weight: 1.2 is real, 0 is none, and 0.25 lets a skirt fly out wide.

**Cloth that looks real** is a matter of size and detail. Use true sizes: a 5 metre sheet folds like a sail, not like a dress. Put a point every 3 to 6 mm for things seen up close and every 15 to 20 mm for flags. Set the weight. Use `stiff` 0.2 to 0.4 at that detail, `substeps` 16 to 24 and `selfCollide`. 150,000 points take about half a second a step on four cores, so that is for films. A game uses 1,000 to 5,000 points and lets the renderer smooth them. Soft things meet point to point: keep the points of both at most two `thickness` apart, or thin things slip through coarse ones.

![Silk in the scenes of physics/silks](pictures/silks.jpg)

[silks/](silks/) made these with [gfx3d](../gfx3d/): a gown that spins, silk pulled off golden letters, ribbons, banners in a desert, silk wrung like a towel and steel balls through sheets. `silks <scene> <folder>` writes one picture after the other for a film.

## Water and wind

`Water.new(level)`, `Water.pool(box)` and `Water.sea(level, waveHeight)` lift and slow what is in them, by shape and density. `heightAt(x, z)` is the surface to draw. `Wind.new(speed)` pushes light things, and `at(place)` gives the gusts for grass and smoke. Call `step(&mut world, dt)` on each before `world.step`.

## Saving, replays and networks

`world.save(&mut bytes)` appends everything that moves, joints and sleep included, and `world.restore(bytes)` goes back to it. The world must have made the same hulls, meshes and terrain in the same order, with the same build of the program. After that it repeats itself exactly, which is what rollback needs. `world.checksum()` tells whether two worlds still agree.

Things that run next to the world are not in the bytes. `Character`, `Water` and `Wind` are plain values that you can copy. A `Vehicle` keeps its state in `wheels`, `gear` and `rpm`, and soft things in `points` and `speeds`.

## Threads

```silk
var threads = p.Threads.start(system.syncAllocRef(), 4)
world.setJobs(threads.jobs())
```

Without this everything runs on the calling thread. To use the job system of your own engine, fill in a `Jobs`.

## Speed

Milliseconds per step on a cloud machine with 4 cores, LLVM `-O3`, next to Rapier 0.34 with its SIMD and parallel features on and default settings:

| Scene | 1 thread | Rapier | 4 threads | Rapier |
| --- | --- | --- | --- | --- |
| Pyramid of 1,830 boxes | 8.5 | 9.8 | 4.4 | 8.5 |
| Heap of 2,000 mixed shapes | 8.9 | 9.5 | 5.4 | 6.7 |
| 100 chains of 20 links | 10.6 | not measured | 5.1 | not measured |

These are medians of a few runs on a shared machine where single runs differ by up to 30%, so on one thread the two are about level. The engines also solve in different ways: this compares time and not quality. Measure your own scenes: `silk build --target bench --backend=llvm`, then `.silk-cache/out/bench [scene] [threads]`. `world.stats()` says where the time went.

## Checks

```sh
silk test                    # in this folder, add --backend=llvm for the other compiler
```

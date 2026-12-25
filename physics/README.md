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

```silk
var flag = p.Soft.cloth(alloc, Transform.identity(), 3.0, 2.0, 30, 20)
flag.pinWhere(|i: u32, at: Vec3| at.x < -1.49)
flag.wind = { 8.0, 0.0, 2.0 }
flag.step(&mut world, dt)                // before world.step
// Draw flag.points with flag.triangles.
```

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

# game

A game engine for people and for agents. Say what is in the world and what happens in a step. Light, shadows, physics, sound, input, menus and finding the way are there already.

```silk
import game { Entity, Game, play }
import gfx3d as g3

struct Score { pub hero: Entity, pub coins: u32 }

fn start(g: &mut Game) {
  g.scene.look(.GoldenHour)
  _ = g.add("ground", g3.plane(60.0, 60.0), g3.material("#6f8a4c").roughness(0.9)).fixed()
  for (var i: u32 = 0; i < 10; i++) {
    const at = g.chance.around(15.0)
    _ = g.add("coin", g3.cylinder(0.4, 0.08), g3.gold()).at(at.x, 1.0, at.z).turn(1.57, 0.0, 0.0).sensor()
  }
  const hero = g.add("hero", g3.capsule(0.3, 1.2), g3.material("#c8452f")).at(0.0, 0.9, 0.0).walker().entity
  g.state<Score>().hero = hero
}

fn update(g: &mut Game) {
  const hero = g.state<Score>().hero
  g.eye.turn(g.input.look(g.dt))
  const way = g.eye.steer(g.input.walk())
  g.walk(hero, way, 5.0)
  if (g.input.pressed("jump")) _ = g.jump(hero, 1.3)
  g.eye.follow(g.position(hero))
  var touches = g.touches(hero)
  while let .Some(touch) = touches.next() {
    if (touch.kind != .Entered) continue
    g.remove(touch.other(hero))
    g.state<Score>().coins++
  }
  _ = g.hud.text("Coins ").count(@cast<i64>(g.state<Score>().coins)).at(.TopLeft, 48.0, 40.0).size(44.0).bold()
}

fn main(argc: i32, argv: **u8) -> i32 { return play(argc, argv, { .title = "Coins", .start = start, .update = update }) }
```

![A thief hides behind a corner while a guard walks by with a torch](pictures/museum.jpg)

![A racing car drives into a tower of crates at sunset](pictures/wreck.jpg)

## Examples

```sh
sh gpu/prepare.sh                      # once, at the repository root: gets the WebGPU library
cd game/examples
silk run --target valley               # opens a window
silk run --target valley -- --do "hold up, wait 2, shot valley.png, dump"   # plays by itself
```

| Example | What it shows |
| --- | --- |
| [coins](examples/coins.silk) | The smallest whole game |
| [valley](examples/valley.silk) | Generated land with forests, rocks and grass, someone who walks there, sounds |
| [museum](examples/museum.silk) | A level drawn with letters, guards who see, hear, follow and find their way, torches in the dark |
| [wreck](examples/wreck.silk) | A car, ramps and towers of crates that fall, a camera that swings behind |

## For agents: from a prompt to a game

1. **Start from an example** that is close, and change it. Each is one file.
2. **Play it without a window.** `--do` takes orders, runs the game as fast as it can, and ends. The same orders always give the same game.
3. **`dump` first.** It tells where everything with a name is, in the world and in the picture, in a second or less. Most mistakes show there: someone fell through the floor, the car did not move.
4. **`shot` then.** Look at the picture. On a machine without a graphics card add `--draft --size 640x360`, and take the good picture last.
5. **Give names** to what matters, and leave the name empty for the hundred crates.
6. For good pictures follow the [guide of gfx3d](../gfx3d/README.md#for-agents-from-a-prompt-to-a-good-picture): a look first, real sizes, materials with a reason.
7. Read `Problem:` at the end of the output. Nothing in a game returns an error, and the first thing that went wrong is told there and by `g.problem()`.

| Order | What it does |
| --- | --- |
| `wait 2.5` | Lets seconds pass |
| `hold up`, `release up`, `tap jump` | An action by its name, or a key: `tap q`, `hold shift` |
| `walk 0.5 1`, `look 30 -5`, `mouse 640 360` | A stick from -1 to 1 right and ahead, degrees to the right and up, and where the mouse is in pixels |
| `shot a.png`, `film out/f 4` | A picture, and four seconds as pictures for 30 a second |
| `dump` | Tells in words what is where |

`--sound a.wav` writes what one would hear. `--seed 7` gives another game of chance.

## Rules that never change

- Metres, kilograms, seconds and radians. Y is up, and everything looks along -Z.
- `update` runs 60 times a second of the game, on every machine. `g.dt` is always the same. Pictures come as often as the screen wants and show moments in between, so motion is smooth.
- Nothing returns an error, and `g.problem()` says what went wrong first.
- Entities are plain numbers. Keep them, copy them, and ask `g.isAlive(it)` when they may be gone.
- While a thing is being made, the game belongs to it. Work out what you need before: `const at = g.chance.around(9.0)` and then `g.add(...).position(at)`.

## Things

| Call | What it makes |
| --- | --- |
| `g.add("crate", shape, material)`, `g.spawn("door")` | An entity with a look, or without one. Goes on with everything below, and ends with `.entity` |
| `.at(x, y, z) .turn(x, y, z) .facing(point) .scale(s) .on(parent)` | Its place |
| `.part(shape, material, x, y, z) .lamp(light) .model(m) .sound(cue)` | More of its look, and a sound that comes from it |
| `.heavy(kg)` | It falls, rolls and can be pushed |
| `.fixed()`, `.driven()` | A wall, or a lift and a door that only the game moves |
| `.sensor()` | Not solid, but tells who comes in |
| `.walker()`, `.car().wheels(shape, material)` | Someone who walks, and something to drive |
| `.effect(g3.fire())`, `.holds(node)` | Fire, smoke and the like that go along, and any node of the scene: `.holds(g.scene.campfire().node)` |
| `.with(Health { 3 })` | Any struct of yours |

Give a thing its size and place before you make it solid. It gets the shape it looks like.

| Call | What it does |
| --- | --- |
| `g.the<Health>(it)`, `g.is<Enemy>(it)`, `g.each<Enemy>()` | A struct of an entity, whether it has one, and all entities with one |
| `g.state<Score>()` | The one value of a type, for what belongs to the whole game |
| `g.touches(it)` | What it touched in the last step: `kind` is `Began Ended Hit Entered Left`, with `other(it) point normal speed` |
| `g.hits(3.0)` | Every hard meeting of two things in the last step, at 3 metres per second or faster, with `point` and `speed`. For sounds, dirt and damage |
| `g.puff(g3.dirt().atOnce(16), at)` | An effect that happens once at a place and is gone. All of them are in [gfx3d](../gfx3d/) |
| `g.remove(it)`, `g.teleport(it, to)`, `g.position(it)`, `g.distance(a, b)`, `g.find("door")` | |
| `g.kick(it, velocity)`, `g.explode(at, radius, strength)`, `g.setVelocity`, `g.velocity`, `g.isGrounded` | Forces |
| `g.look(from, way, far, except)`, `g.under(x, y)` | What a line meets, and what is under a pixel |
| `g.moveTo(it, to, seconds, .InOut)`, `g.scaleTo(it, size, seconds, .OutBack)` | Moves it by itself |
| `g.after(2.0, call)`, `g.every(0.5, call)`, `g.cancel(id)` | Clocks |
| `g.chance.between(a, b)`, `.below(n)`, `.happens(0.3)`, `.around(radius)` | Chance that is the same for the same seed |

`g.scene`, `g.physics`, `g.world` and `g.audio` are the whole [gfx3d](../gfx3d/), [physics](../physics/), [ecs](../ecs/) and [audio](../audio/). `g.nodeOf(it)` and `g.bodyOf(it)` lead there, for joints, ropes, water, films and everything else.

## People, cars and models

`g.walk(it, way, speed)` and `g.jump(it, metres)` move a walker. It climbs steps, slides along walls, rides lifts and pushes crates. `g.the<Walker>(it).landed` is how fast it came down, `g.resize(it, 1.0)` crouches.

`g.drive(car, throttle, steer, handbrake)` drives. For other cars, trucks and tanks make a `Vehicle` with [physics](../physics/) and use `.vehicle(v)`.

`const fox = g.model("fox.glb")` reads a model, `.model(fox)` gives it to a thing, and `g.act(it, "Run").fade(0.2)` plays an animation. It may be asked in every step.

## Finding the way

`g.goTo(it, to, speed)` sends a walker around walls, trees and others. It may be asked in every step with a goal that moves. `g.isGoing(it)`, `g.halt(it)`, and `g.sees(it, other, far, wide)` for eyes. The map is made from everything `fixed()` when somebody needs it. In a large world call `g.mapWays()` at the end of `start`, because it takes a moment. `g.ways` is the map and the crowd of [nav](../nav/), for doors and questions of your own.

## The camera

`g.eye.follow(point)` stays behind something and comes closer when a wall is in between. `g.eye.from(point)` looks through someone's eyes. `g.eye.turn(g.input.look(g.dt))` turns it with the mouse and the stick, `g.eye.steer(g.input.walk())` is the way to walk as the player sees it, and `g.eye.shake(0.5)` shakes. Its fields are `distance above aside yaw pitch lowest highest lag avoids`. Without `follow` and `from` the game moves `g.scene.camera` by itself.

## Input

`g.input.walk()` and `g.input.look(g.dt)` come from W A S D, arrows, mouse and gamepad together. `held`, `pressed` and `released` ask for an action. There are `jump run crouch use fire aim reload back start accept up down left right`, and `g.input.bind("dash", .KeyQ)`, `bindPad` and `bindMouse` make more. The mouse is held in the window while a game asks `look` and shows no buttons.

## Words and menus

`g.hud` is [hud](../hud/). It is empty at the start of every step, so say in `update` what should be there: `g.hud.text("Score ").count(7).at(.TopRight, 48.0, 40.0)`. `if (g.hud.button("Play").at(.Middle, 0.0, 0.0).hit())` works with mouse, keys and gamepad. `g.onScreen(point)` with `.over(x, y)` puts a sign above something in the world. `g.paused` stops time but not `update`.

## Land

`g.land("hills", &terrain, Palette.meadow())`, `g.plant(places, Tree.of(.Pine), seed)`, `g.rocks(places, size, seed)` and `g.strew(places, &mesh, material, sway)` put what [scenery](../scenery/) makes into the game, solid where it should be.

## Levels

`g.enter(second)` goes to another level, and `g.enter(start)` begins again. `second` is a function like `start`: it finds an empty world, scene and space, and a new camera. States such as the score go on, and so do kinds, the input, the time and music that belongs to nothing. Whatever a state keeps of the old level is gone, so let `second` set its entities, nodes, models and textures again. `update` is the same for all levels, so keep in a state which one it is if they play differently.

## Saving

`g.kind("crate", make)` teaches how to make something, and `g.make("crate")` makes it. `g.save(&mut bytes)` writes all entities with their structs, and `g.load(text)` builds them again through their kinds.

## What is missing

- Games open a window on Linux and macOS, not on Windows yet. They have been played on Linux only, with a software GPU on a virtual screen. Nobody has measured pictures per second on a graphics card yet, tried a real gamepad, or listened to the sound of the examples.
- There is no editor and no playing together over a network.
- Several players on one screen need a split picture, which is not there.

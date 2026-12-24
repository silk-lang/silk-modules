# ecs

A world of entities made of components. For games, and for anything else that has many things with
different parts: simulations, animated scenes, editors, dashboards. It has no dependencies.

```silk
import ecs { Entity, World }

pub struct Place { pub x: f32, pub y: f32 }
pub struct Speed { pub x: f32, pub y: f32 }

struct Moving<'w> { pub place: &'w mut Place, pub speed: &'w Speed }

var world = World.new(alloc)
const fox = world.spawn("fox").with(Place { 0.0, 0.0 }).with(Speed { 1.0, 2.0 }).entity

var moving = world.query<Moving>()
while let .Some(it) = moving.next() {
  it.place.x += it.speed.x * dt
  it.place.y += it.speed.y * dt
}
```

A component is any struct. Nothing has to be declared or registered for it.

[example/main.silk](example/main.silk) is a whole program.

## Queries

A query is a struct. Its fields say what an entity must have.

| Field | Meaning |
| --- | --- |
| `&'w C`, `&'w mut C` | The component. Entities without one are skipped |
| `Option<&'w C>`, `Option<&'w mut C>` | The component if there is one |
| `Entity` | The entity itself |
| `With<C>`, `Without<C>` | Skip entities that lack, or have, a `C` |

`world.first<Player>()` gives the first match and `world.countOf<Enemy>()` the number of matches.
For one entity, `world.get<Speed>(fox)` is an option. `world.the<Speed>(fox)` is the component
itself, and stops the program with its name when the entity has none.

## Changes during a query

`spawn`, `despawn`, `add` and `remove` move components around, so the compiler refuses them while a
query is in use. Ask for them with `later()` and they happen at the next `flush()`:

```silk
while let .Some(it) = arrows.next() {
  if (it.arrow.age > 5.0) world.later().despawn(it.entity)
}
world.flush()
```

`later().spawn(...)` returns its entity at once, so other changes can already refer to it.

## The tree

`spawn("wheel").under(car)` puts an entity below another. Removing the car removes its wheels.
`parentOf`, `childrenOf` and `attach` do the rest.

## States and messages

`world.state<Score>()` is the one `Score` of the world. It starts out empty.

`world.send(Hit { ... })` is readable by every system through `world.messages<Hit>()` after the next
`world.turn()`, and gone after the one that follows. Call `turn` once per step.

## Files

`world.save(&mut text)` writes everything as JSON and `world.load(text)` adds it to a world.
Handles inside components keep pointing at the right entity. A file that describes one thing can be
loaded many times, which makes it a template.

```json
{"entities":[
  {"id":1,"name":"car","Place":{"x":1.5,"y":2.0}},
  {"id":2,"name":"wheel","parent":1,"Place":{"x":0.4,"y":0.0}}
],"states":{"Score":{"points":7}}}
```

Components made of numbers, booleans, enums, options, arrays, `ByteBuf`, entities and structs of
those are saved. Others, such as anything with a pointer, are left out, and so is a type marked with
`world.neverSave<C>()`. A world can only load components it has met: call `world.knows<C>()` for
those that no entity has had yet. Fields missing from the file are zero and unknown fields are
skipped, so old files still load after a component changes.

## When something goes wrong

Calls that cannot work do nothing. `world.problem()` tells the first thing that went wrong, or is
empty.

## Speed

Entities with the same components are stored together, one array per component. On a cloud x86-64
machine with 100,000 entities of three components (`bench/main.silk`, `-O3`, one run, so read them
as rough sizes):

| | LLVM | Direct |
| --- | --- | --- |
| Move an entity in a query | 2.2 ns | 2.8 ns |
| Look up another component by entity | 14 ns | 17 ns |
| Spawn with three components | 112 ns | 106 ns |
| Add a tag through `later` | 95 ns | 84 ns |
| Despawn | 24 ns | 36 ns |

Run it with `silk ecs/bench/main.silk --root ecs -O3 --backend=llvm -o /tmp/ecs-bench`.

A world holds up to 512 component types, and a query up to 24 fields. A world belongs to one thread.

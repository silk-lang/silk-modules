# nav

Finds the way over ground, for one walker or for a crowd. For games, simulations of buildings and
streets, and animated extras. Works on any triangles and needs only the math types of
[gfx_math](../gfx_math/).

```silk
import nav { Crowd, Ground, Search, Walker }

var ground = Ground.new(alloc, Walker.person())
ground.mesh(corners, indices)
ground.block(center, size)
ground.build()

var search = Search.new(alloc)
const path = search.path(&ground, from, to)
```

`Walker` says how wide and tall the walker is, how high it steps and how steep it climbs. `build`
measures where such a walker can stand. Bridges, storeys and stairs work, because every column of
the world has a place for each floor in it. `heights` adds terrain.

A path is the list of corners to walk through. When the goal cannot be reached, `complete` is false
and the path ends as close as one can get. `nearest` finds the closest point one can stand on, `sees`
tells whether the straight way is free, and `slide` moves along walls.

`addObstacle(at, radius, height)` closes a door or parks a car. New paths go around it, and
`removeObstacle` opens the way again.

`search.flow(&ground, goal)` works out the way from everywhere at once. Ask it for
`direction(&ground, at)` when hundreds share one goal.

## Crowds

```silk
var crowd = Crowd.new(alloc)
const guard = crowd.add(&ground, start, 1.5)
crowd.go(&ground, guard, post)

crowd.step(&ground, dt)
const at = crowd.at(guard)
```

Everyone walks a path of their own, passes others without touching, and looks for another way when
pushed off it.

## When something goes wrong

`ground.trouble` and `crowd.trouble` tell what, or are empty.

## Speed

A town of 100 by 100 metres with 80 buildings and columns of 20 cm, on one core of a cloud x86-64
machine (`silk run --target bench --backend=llvm`, middle of three runs, on a busy machine):

| | LLVM | Direct |
| --- | --- | --- |
| Measure the ground | 45 ms | 50 ms |
| A path all the way across | 4 ms | 6 ms |
| A flow over all of it | 17 ms | 22 ms |
| A step of a crowd of 200 | 0.7 ms | 2.9 ms |

`cell` in `Walker` trades precision for speed. With `cell` as large as the radius the ground has a third
as many places. Paths keep up to about two cells more distance from walls than the radius asks for.

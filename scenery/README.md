# scenery

Land, trees, rocks and grass made from numbers, and good places to put them. For games, films and
architecture. It gives plain triangles with colours, so any renderer, physics engine or file format
can take them. Needs only the math types of [gfx_math](../gfx_math/).

```silk
import scenery { Cover, Palette, Terrain, Tree, scatter }

const land = Terrain.new(alloc, 400.0, 401, 7).mountains(80.0, 260.0).rain(60000)
const ground = land.mesh(Palette.meadow())

const oak = Tree.of(.Oak).grow(alloc, 1)
const places = scatter(alloc, &land, Cover.every(7.0).upTo(25.0).patchy(60.0, 0.5), 1)
```

`cd scenery/example && silk run` writes a valley as `build/valley.glb`, which Blender and other
viewers open.

The same seed always gives the same thing. Another seed gives another one of the same kind.

## Land

`Terrain.new(alloc, size, columns, seed)` is flat, `size` metres wide, with the middle at zero. Then
shape it, in the order in which it should happen:

| | |
| --- | --- |
| `hills(height, wide)`, `mountains(height, wide)` | Add to what is there. `wide` is how far apart they are |
| `island(part)` | Sinks below zero towards the edges |
| `terraces(height, sharp)` | Steps, as in canyons |
| `rain(drops)` | Carves valleys and fills flat land |
| `settle(degrees, rounds)` | Lets steep slopes slide |
| `flatten(x, z, radius)` | Room for a house or a camp |
| `road(points, wide)` | Level across, and follows the land along |
| `shape(rule)` | Your own rule, from x, z and the height so far |

`height(x, z)` is exactly on the triangles of the mesh, so nothing floats. `normal`, `slope`, `path`
and `hit` answer the other questions about a place. Physics and pathfinding take `values()`, with
`corner()` and `spacing()`.

`mesh(palette)` colours the land by height, slope and wear. `Palette` has `meadow`, `desert`,
`winter` and `volcanic`, and every colour in it can be changed. For large land, `tile` gives one part
with fewer triangles the farther it is away.

## Trees and other things

`Tree.of(kind)` knows `Oak`, `Birch`, `Pine`, `Palm`, `Dead` and `Bush`. Its fields change the height,
the spread, the leaves and the colours. `grow` returns bark and leaves as two meshes, because they
are two materials. `simpler(0.2)` is the same tree with a fifth of the leaves, for far away.

`rock(alloc, size, detail, seed)`, `grass(alloc, height, blades, seed)` and
`flowers(alloc, height, count, petals, seed)` give one mesh each. Make three or four of a kind and
draw them many times.

Leaves and blades have triangles for both sides. Use a material that hides back sides, which is the
usual one.

## Places

`scatter(alloc, &land, cover, seed)` returns places with a position, a turn and a scale. `Cover` says
where: `every(metres)`, `above`, `below`, `upTo(degrees)`, `patchy(wide, share)`, `sizes(from, to)`.
Roads and levelled places stay free, unless `evenOnPaths()`. `within(...)` fills a part of the land,
and neighbouring parts fit together. `keepAway` removes the grass under the trees.

## When something goes wrong

`land.trouble` tells what, or is empty. A mesh that ran out of memory has `failed` set.

## Speed

On one core of a cloud x86-64 machine (`silk run --target bench`), a single run:

| | LLVM | Direct |
| --- | --- | --- |
| Mountains, 513 by 513 heights | 79 ms | 111 ms |
| Rain, 100,000 drops | 467 ms | 429 ms |
| Coloured mesh, 524,288 triangles | 200 ms | 300 ms |
| An oak, 26,112 triangles | 2 ms | 8 ms |
| Scattering 75,780 places | 233 ms | 235 ms |

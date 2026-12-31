# gfx3d

Scenes in 3D for pictures, films, tools, data and games. A few lines give a lit, shadowed picture that looks finished, and everything can be changed from there.

![A street lit by neon signs](pictures/neon-street.jpg)

```silk
import gfx3d as g

var scene = g.Scene.new(a)
scene.look(.GoldenHour)
scene.add(g.plane(200.0, 200.0), g.material("#7a8a5a").roughness(0.9))
scene.add(g.sphere(1.0), g.gold()).at(0.0, 1.0, 0.0)
scene.camera = g.Camera.at({ 4.0, 2.0, 6.0 }).lookAt({ 0.0, 1.0, 0.0 })
try g.savePng(a, &mut scene, "hello.png", 1280, 720)
```

Run it from [examples](examples/):

```sh
sh gpu/prepare.sh                      # once, at the repository root: gets the WebGPU library
cd gfx3d/examples
../../tools/silk run --target hello                # writes hello.png
../../tools/silk run --target film -- preview      # writes film00000.png and so on, small and quick
../../tools/silk run --target gallery -- street neon street.png 1280 720 24
../../tools/silk run --target model -- fox.glb fox.png Run 0.3
../../tools/silk run --target viewer -- fox.glb    # opens a window: drag to turn, scroll to come closer
```

Pictures and films need no window or screen. On a machine without a GPU, point `VK_DRIVER_FILES` at a software Vulkan driver such as lavapipe or SwiftShader. macOS draws with Metal and needs nothing.

For the film examples and tests use Silk `13526-b15d44023c9f` with its matching standard library, as in the [repository setup](../README.md#quick-start). The [showcase](showcase/) has four dense-mesh examples: [Mirage](#mirage) for exploring a scene, [Sentinel](#sentinel) for inspecting one scan, [Inversion](#inversion) for instancing and [Vespers](#vespers) for combining carved surfaces with simulated cloth.

## Browser

Build the [example](browser/) from the repository root with the [pinned toolchain](../README.md#graphics-quick-start). This target uses the browser WebGPU host and needs no Dawn installation.

```sh
(cd gfx3d/browser && ../../tools/silk build --target scene)
python3 -m http.server 3000 --bind 127.0.0.1
```

Visit [localhost:3000/gfx3d/browser/](http://localhost:3000/gfx3d/browser/) in a WebGPU browser. The example polls for an adapter and device on animation frames, connects `Device.canvasSurface("#scene")`, then draws twelve frames for temporal antialiasing. Use HTTPS when serving beyond localhost. Freestanding builds omit window, file and native timing APIs. Use in-memory assets. Dense mesh preprocessing runs on one thread.

For a responsive loading screen, wrap both renderer construction and `renderer.prepare(&mut scene, format)` in the browser host's preparation scope. Pass the configured surface format for `copyTo` or zero for an offscreen scene.

```js
const ready = await host.preparePipelines(
  () => host.call('prepare'),
  (done, total) => { if (total) status.value = `Preparing ${done} / ${total}` }
)
```

The callback runs synchronously and can create render pipelines. The host compiles them with `createRenderPipelineAsync`. Await completion before encoding draws. On rejection, discard the failed setup and report the error. Progress counts render pipelines in this call. Compute work and other resource creation can still take time. Preparation uses the current views, materials and effects. Repeat it after significant changes to avoid compiling newly visible variants during a frame. Native callers can use the same `prepare` method synchronously.

### Small screens

Set `scene.effects = g.Effects.phone()` after selecting a look. For interactive frames the preset renders at 67% of each dimension, about 45% of the internal pixels. It uses two 1024² sun shadow cascades in place of High's four 2048² cascades. Full-size output and some passes still run at display resolution. Still images use full scale.

The preset disables bloom, ambient occlusion, reflections and bounce. Keep global lighting at zero to avoid tracing. Glass adds shadow passes and fog shafts add a lighting pass. Profile on the target device before raising quality or increasing the canvas size.

## Rules that never change

- Metres, seconds and radians. `g.deg(45.0)` converts.
- Right-handed, Y up. A camera or light looks along -Z.
- Colours are written the way designers write them, `"#ffb84d"`, and light is added up linearly.
- A light of intensity 1 makes a white surface that faces it exactly white, one metre away for lamps. A lamp 4 metres away needs 16.
- Check `scene.problem()` for the first rejected scene edit. File and GPU operations return a `Result`, as do checked operations such as configuring [textiles](TEXTILES.md) or [optics](OPTICS.md) and [developing a frame](DEVELOP.md).
- `Node`, `Shape`, `Material`, `Light` and `Camera` are plain values. Copy them freely.

## For agents: from a prompt to a good picture

1. Choose a **look** first. It sets sky, sun, fog, exposure and grading together: `Studio GoldenHour Noon Overcast Sunset BlueHour Night Neon Snow Desert`. Products and portraits want `Studio`. Outdoor scenes want `GoldenHour`.
2. Put a **ground** under things. A floor with roughness 0.1 to 0.35 gives reflections, and contact shadows make objects sit.
3. Use **real sizes**. A door is 2 metres, a person 1.8. Light, fog and focus all depend on it.
4. Give surfaces **materials with a reason**: `gold() chrome() glass() carPaint("#c81030") silk("#0f6b52") skin("#e0a58a")`, or `g.pattern(&mut scene, .Planks, dark, light)` for wood, brick, marble, tiles, fabric, rock and more, without any files.
5. Replace `box` with `roundedBox` for anything made by people. Edges that catch light look real.
6. Choose a **lens**: `.lens(28.0)` for places, `50.0` for things, `85.0` for portraits. Add `.depthOfField(2.0, distance)` for close-ups. Still pictures of 24 frames or more look through every point of the lens and of soft lights, so blur and shadows are as smooth as in a photo: `savePngWith(a, &mut renderer, &mut scene, "close.png", 40)`.
7. **Look at the result.** `savePng` with 480 by 270 pixels is quick. Read the picture, fix what is wrong, and save the large one last.

## The scene

| Call | What it does |
| --- | --- |
| `scene.add(shape, material)` | Puts a thing into the scene. Goes on with `.at(x, y, z) .turn(x, y, z) .scale(s) .stretch(x, y, z) .lookAt(point) .parent(node) .name("door") .tag(7) .tint("#ff0000") .visible(false) .castShadow(false)`. End with `.node` to keep the handle |
| `scene.group()` | An empty node that others follow with `.parent(group)` |
| `scene.light(g.point().color("#ffd9a0").intensity(20.0))` | A lamp. Also `sun() spot() area(w, h)`, with `.kelvin(3200.0) .range(m) .cone(inner, outer) .radius(m) .shadows(false)` |
| `scene.instances(shape, material, transforms)` | Thousands of copies in one draw, with `.colors(list)` and `.sway(metres)` for wind |
| `scene.edit(node)` | Changes a node later, with the same words as `add` |
| `scene.setPose(node, position, rotation)`, `scene.setPoses(nodes, transforms)` | Moves bodies, for example from physics |
| `scene.teleport(node)` | The next move is a jump, without motion blur |
| `scene.pick(x, y, aspect)`, `scene.raycast(ray)` | What is under a point of the picture, 0 to 1, or along a ray: node, tag, point, normal, distance |
| `scene.find("door")`, `scene.world(node)`, `scene.bounds(node)`, `scene.remove(node)` | Finds, measures and removes |
| `scene.line(from, to, "#ff0000")`, `scene.lines(segments)` | Lines for one frame, for helpers and debugging |
| `scene.overlay(texture, quads)` | Flat rectangles over the next frame, see [menus and scores](#menus-and-scores) |
| `scene.advance(dt)` | Lets time pass. The only call that does |

**Shapes** stand on their centre, and a plane faces up: `box cube roundedBox sphere icosphere plane panel circle ring cylinder taperedCylinder cone prism pyramid capsule torus torusKnot tetrahedron octahedron dodecahedron icosahedron`. The same shape added a thousand times is one mesh and one draw.

**Your own meshes** are a `Geometry`: `Geometry.from(a, positions, indices)`, `tube(a, points, radius, closed)`, `lathe(a, profile, segments)`, `heightfield(a, width, depth, cells, height)`, or any shape with `shape.geometry(a)`. Change them with `.translate .rotate .scale .center .subdivide .displace .flat .with(other)`, and hand them over with `scene.mesh(geometry)`, which gives a `Shape`. `scene.updateMesh(shape, geometry)` replaces it later.

For surfaces that aren't heightfields, `g.parametric(a, columns, rows, point)` samples `point(across, up)` on a shared grid. Both coordinates run from 0 to 1 and become the UVs. Each cell gives two triangles, with smooth normals and tangents. Both cell counts must be positive. The [carved arches](showcase/tracery.silk) use this with `Dense.build`.

```silk
var relief = g.parametric(a, 120, 80, |across, up| g.Vec3.new(across, up, 0.15f * across * up))
var shape = scene.mesh(relief)
scene.add(shape, g.gold())
```

**Memory**: equal shapes and materials are kept once, and nodes that you remove make room for others. Meshes, textures and files stay until `scene.removeMesh(shape)`, `scene.removeTexture(texture)` or `scene.removeModel(model)`, which also free them on the GPU. For a new level you can also start a new `Scene` with the same window or renderer. A renderer holds one scene at a time, so give each its own when you draw two of them in every frame.

![Fifteen materials in a studio](pictures/studio-materials.jpg)

**Materials**: `.roughness .metalness .emissive(color, strength) .opacity .cutout .doubleSided .clearcoat .sheen .transmission .thickness .absorption .ior .iridescence .anisotropy .subsurface`, and textures from `scene.texture(image)` with `.map .normalMap .ormMap .emissiveMap .repeat(u, v) .triplanar(metres)`. `g.unlit(color)` ignores light, for data and UI. Glass throws a light shadow that follows its colour and is dark at the rims of solid things.

**Your own shading**: `scene.shader(wgsl)` takes a WGSL function `custom` that changes the surface before it is lit. It can read the seconds in `frame.eye.w` and four numbers from `material.shader(id, a, b, c, d)`.

Use `try scene.loadTexture("stone.jpg")` for PNG, JPEG or HDR files and `try scene.loadShader("stone.wgsl")` for a custom surface function. The renderer compiles the shader when it draws the material. Transparent shaders can sample `sunShadow` too, as in the [light shafts](showcase/shafts.wgsl).

```wgsl
fn custom(s: ptr<function, Surface>, params: vec4f) {
  let wave = sin((*s).world.y * params.x + frame.eye.w);
  (*s).glow += vec3f(0.1, 0.6, 1.0) * smoothstep(0.9, 1.0, wave) * params.y;
}
```

**Sky, air and lens**: `scene.sky = g.Sky.timeOfDay(17.5)`, or `.gradient(top, horizon, ground) .studio(color) .picture(hdrTexture)`. `scene.fog = g.Fog.height(0.02, 0.3).volumetric(1.0)` gives light shafts. `scene.effects` is a plain struct: `exposure autoExposure tone bloom occlusion reflections bounce globalLight detail motionBlur contrast saturation warmth vignette grain aberration sharpen quality scale pieces`. `Effects.plain()` keeps colours exactly as given.

**Flat shapes made solid**: an `Outline` has curves and holes, and `extrude` gives it depth and round edges.

```silk
var gear = g.Outline.star(a, 12, 1.0, 0.8).without(g.Outline.circle(a, 0.3), 0.0, 0.0)
var solid = scene.mesh(g.extrude(a, &gear, 0.3, 0.04))          // 0.3 m deep, edges with a radius of 0.04 m
scene.add(solid, g.chrome())
var heart = g.Outline.path(a, "M12 21C5 15 2 12 2 8a5 5 0 0110-2 5 5 0 0110 2c0 4-3 7-10 13z").fit(1.0)   // SVG path, 1 m high
```

There are also `Outline.rectangle circle polygon`, or `move line quad cubic close` by hand. Text and whole SVG pictures are in [lettering](../lettering/).

![Crumpled silk under a window](pictures/silk.jpg)

**Cloth**: `silk satin chiffon velvet linen cotton denim`, each with a colour: `g.silk("#0f6b52")`. They are lit thread by thread, so silk gets its broad bands of light and dark folds, and close-ups show the weave. Cloth needs a mesh with **UVs in metres**. `Geometry.sheet` makes one from a grid of points and lays a smooth surface over them, so a physics cloth with 2 cm between points is enough for soft folds:

```silk
var cloth = p.Soft.cloth(a, place, 2.0, 2.0, 100, 100)                      // the physics package
var sheet = scene.mesh(g.Geometry.sheet(a, cloth.points.asSlice(), 100, 100, 2.0, 2.0, 5))
scene.add(sheet, g.silk("#0f6b52"))
```

Physics keeps cloth a few millimetres above the floor, and the shadow in that gap shows as a dark line around it. Move the node down by the thickness of the cloth, but for about 1 mm.

On other shapes, tell how many metres their UVs cover: `g.velvet("#5a1238").repeat(1.2, 0.8)`. For a cloth of your own, change `material.weave` or pass a `Weave` to `material.woven`: thread count, share of the warp, colours of warp and weft, creases, holes, shine. Cloth looks real under **large soft lights** such as `g.area(1.8, 1.4)` or an overcast sky, with colours that are not fully saturated. Small lamps make it look like plastic. `material.translucent(0.4)` lets light through any thin sheet: paper, leaves, lampshades.

**Sunlight through cloth** arrives in its colour. Behind a red silk with `translucent(0.4)` the floor has a red shadow, soft inside and the softer the farther away the cloth hangs, and silks behind each other darken and mix. That is exact for the first three layers of cloth, folds included, and for everything behind the last one. Cloth in between gets about the right light. Woven materials send most of the light nearly straight on, so a silk with the sun behind it throws more colour on the floor than into the eye. Fog with shafts and particles take the colour, too. This works for every translucent material in the light of `g.sun()`. The shadows that lamps cast are black behind translucent things, but with `globalLight` some of their light comes through.

## Light that bounces

```silk
scene.effects.globalLight = 1.0          // 0 is off, which is the default
```

Light then goes from surface to surface through the whole scene, also from things that are not in the picture. A red wall colours the floor, sun through a window lights the room, lamps and glowing things light what is around them, and closed rooms are dark. Mirrors show what is behind the camera. Nothing is baked: lamps, doors and things may move at any time, and the light follows within a second or two at 60 frames per second. Still pictures wait until it has settled.

![A room lit through one window, without and with globalLight](pictures/room-light.jpg)

It needs no special graphics card. Up to four grids of points around the camera remember the light that arrives from each side. Compute shaders send rays from the points that a surface needs, through a tree of all triangles, and still pictures also send rays from every pixel. Keep in mind:

- **Walls need thickness.** Give houses walls of 10 cm or more. Light finds its way through walls that are single sheets.
- Rays see the plain colour of a material, averaged over its texture. They do not run `scene.shader`, and they pass by glass, particles, sprites, decals and characters with bones. All of these are lit by the bouncing light.
- Translucent things light what is behind them, and sunlight goes on through them in their colour.
- The air takes part, too. Fog is dark in a closed room, takes the colour of lit walls next to it and is bright at a door or window, with and without `volumetric`. Beyond the grids, and wherever `globalLight` is off, all fog has the light of the sky. Particles take the light at their middle.
- Groups of more than 60000 copies, and swaying ones of more than 2000, do not take part.
- All triangles that take part have to fit into one buffer of the GPU: 2.8 million when that may hold 128 MB, which is the least that WebGPU promises. Beyond that the largest meshes are left out, and `scene.problem()` says so. A dense mesh (see below) counts with its stand-in only.
- In films the light goes on from picture to picture, and moving things change it within a few of them. It settles anew, with about ten more frames of drawing, at the start, after a cut, when the camera leaps to another place and when a lamp or something that glows goes on or off. `renderer.cut()` before `exposeFrame()` asks for that, for example when a door opens at once.
- The gallery has two scenes to look at: `cornell` and `room`. The last number is `globalLight`: `silk run --target gallery -O3 -- room "" room.png 960 540 48 0 1`.

## Meshes with millions of triangles

For a close look at dense meshes, [Mirage](#mirage) takes the camera through a ravine built from rock scans. Press **2** to see the pieces the GPU chose alongside the lit scene.

```silk
var rock = g.Dense.build(a, &geometry)                 // about a second for half a million triangles
var shape = scene.denseMesh(rock)                      // a Shape like any other
scene.add(shape, g.material("#8d5a3c").roughness(0.9))
scene.instances(shape, stone, places)

var statue = try scene.load("statue.glb")
scene.makeDense(statue, 100000)                        // its parts with at least that many triangles
```

![A canyon with 1500 boulders](pictures/canyon.jpg)

Dense meshes work like Nanite. `build` cuts the triangles into pieces of up to 128 and makes coarser and coarser versions of small groups of them, whose borders always fit together. In every frame the GPU itself picks, for the camera and for each shadow, pieces whose error is smaller than a pixel, and leaves out what is outside of the view or hidden behind other things. So the cost follows the size of the picture and not the number of triangles: the canyon above has half a billion. This picture needs about three million of them, a live frame of the same size half as many, and the shadows some six million more whenever they have to be drawn again. What changes between two levels is smaller than a pixel, and nobody has to make levels by hand.

`scene.effects.detail` says how fine that is. 1 allows errors of a pixel in the picture, 2 of half a pixel, and 0.5 of two pixels. Still pictures and films are three times as fine.

To see the pieces, or to show them in a film:

```silk
scene.effects.pieces = 1.0                             // every piece in a colour of its own. 2 colours every triangle, 0 is off
scene.effects.piecesTo = 0.5                           // only in the left half. From 0 to 1, this wipes them in from the left
scene.effects.piecesFrom = 0.0                         // from 0 to 1, this wipes them out again
```

![The same canyon, on the left with its pieces](pictures/pieces.jpg)

Ordinary meshes are grey there, and fog, glass and particles are missing. The other half of the picture stays exactly as it was. Between 0 and 1 `pieces` fades in, and between 1 and 2 it goes over to the triangles.

Set `scene.effects.pieces = 3.0` to see the levels of detail. Orange pieces use the original triangles. Each step toward blue represents another round of simplification, up to six or more. The shader follows the groups that made each piece, not its distance from the camera. The fine lines are triangle edges. Values between 2 and 3 blend the triangle and level views.

For frame-accurate counts, set `renderer.trackDetail = true` before `render`. This waits for the GPU, so leave it off for timing runs. `renderer.stats.cameraPieces` and `cameraTriangles` count the dense geometry selected for the camera, including pieces recovered in the second visibility pass, without shadows or ordinary meshes. `sourcePieces` counts the selected pieces at original detail. These are selection counts, not counts of triangles that cover a pixel. See [Sentinel](#sentinel) for a filmed example.

`build` uses all processors. To do it only once, keep the result: `try rock.save(a, "rock.dense")`, then `try g.Dense.load(a, "rock.dense")`. Good to know:

- They are for things that stand still or move as a whole. Swaying groups, see-through materials and decals draw a stand-in with about 24000 triangles, and so do `raycast`, `pick` and the rays of `globalLight`. Characters with bones stay ordinary meshes.
- Smooth meshes with shared corners shrink best. When every triangle has corners of its own, as after `.flat()`, the pieces hold about half as many triangles.
- Leaves and grass get thinner in the distance, because small triangles vanish one by one.
- When a view needs more than the buffers of the GPU can hold, the shadows get coarser first, and then the picture.
- All of the mesh stays in the memory of the GPU, about 30 bytes for each triangle, and up to 130 when no corners are shared. When it does not fit, `scene.problem()` says so, and the stand-ins are drawn.
- Below some ten thousand triangles an ordinary mesh is just as good.

## Fire, smoke, rain and marks

```silk
scene.campfire().at(0.0, 0.0, 0.0)                       // fire, smoke, embers and a flickering light
scene.explosion().at(4.0, 1.0, 0.0)                      // once, and it cleans up after itself
scene.particles(g.rain()).at(0.0, 10.0, 0.0)

var tap = scene.particles(g.sparks()).at(0.0, 1.0, 0.0).node
scene.emit(tap, false)                                   // turns it off, scene.burst(tap, 40) lets 40 out at once
```

`fire smoke embers sparks blast dust dirt rain snowfall magic fireflies confetti bubbles spray steam` are recipes. A recipe is a plain value, so change what you like, or start from `g.particles(.Soft)`:

```silk
var portal = g.magic("#38e1ff").perSecond(300.0).fromDisc(1.2).life(0.5, 1.5).swirling(0.8, 1.0, 1.2)
portal.follows = true                                    // moves along with its node
scene.particles(portal.picture(sheet, 8, 8))             // a texture with 8 by 8 pictures that play over its life
```

Particles leave along the Y axis of their node. They take light and shadow, fade where they touch surfaces and drift with `scene.wind`. Where one is follows from its birth and the time alone, so films show the same picture at the same second.

```silk
scene.decal(g.material("#17191c").map(puddle).roughness(0.03), 2.0, 2.0).at(0.0, 0.0, 0.0)   // painted onto what is below
scene.decal(hole, 0.1, 0.1).standOn(hit.point, hit.normal)                                    // where a ray hit
scene.sprite(tree, 3.0, 5.0).at(6.0, 2.5, -8.0).upright()                                     // a picture that faces the camera
```

`Image.mask(f)` cuts a picture out. Glass does not show the decals behind it yet.

## Films

A `Timeline` moves anything over time. `film.seek(&mut scene, seconds)` puts the scene at any moment, forwards or backwards, always with the same result.

```silk
var film = g.Timeline.new(a)
film.scale(logo).values(0.0, 1.0).lasts(0.9).ease(.OutBack)
film.turn(logo).to(0.0, g.TAU, 0.0).lasts(4.0).ease(.InOut)
film.move(ball).start(0.0, 5.0, 0.0).to(0.0, 0.35, 0.0).at(0.4).lasts(1.1).ease(.OutBounce)
film.camera().through(points, false).follow(logo).lasts(4.0)
try g.saveFrames(a, &mut scene, &mut film, "out/film", { .width = 1920, .height = 1080, .fps = 30 })
```

`move turn scale tint material light show camera target fov focus exposure hour clip call` all work this way, with `.at(seconds) .lasts(seconds) .ease(kind) .times(n) .forever() .andBack()`. A movement without `start` goes on from where the one before it ended. `saveFrames` averages several moments per frame while the shutter is open, which gives real motion blur.

To time the camera and its aim together, pass `g.cameraPath` keys in strictly increasing seconds. It interpolates both positions with a continuous velocity even when the keys are unevenly spaced. It eases to rest at each end and holds the pose outside the shot. A single key gives a fixed shot; an empty path looks down −Z from the origin.

```silk
var keys: [3]g.CameraKey = {
  { 0.0, { 0.1, 1.2, 0.4 }, { 0.0, 1.2, 0.0 } },
  { 2.0, { 0.4, 1.3, 0.8 }, { 0.0, 1.3, 0.0 } },
  { 9.0, { 0.0, 2.0, 6.0 }, { 0.0, 1.5, 0.0 } },
}
var pose = g.cameraPath(keys[..], seconds)
scene.camera = g.Camera.at(pose.eye).lookAt(pose.target).lens(42.0)
```

For custom render loops, `try g.framePath(a, "out/shot-", 42, ".png")` returns a buffer containing `out/shot-00042.png`. The [showcases](showcase/record.silk) use this naming convention to pair GPU readings with live-rendered frames. For sampled exposures and resumable exports, see [Film](FILM.md).

## Models and characters

`scene.load` reads glTF and GLB files with meshes, materials, lights, skeletons, face shapes and animations. Most tools export GLB: Blender, Maya, Mixamo through Blender.

```silk
var fox = try scene.load("fox.glb")
var one = scene.spawn(fox).at(0.0, 0.0, 0.0).node     // as often as you like
scene.play(one, "Run")                                // blends over from what played before
scene.play(one, "Wave").layer(1).from("Spine").once() // only the upper body, on top
```

| Call | What it does |
| --- | --- |
| `scene.play(node, "Run")` | Asking again for what already plays changes nothing, so it may run every frame. Goes on with `.fade(seconds) .speed(times) .once() .then("Idle") .layer(n) .from("Spine") .weight(share) .additive() .startAt(seconds) .rootMotion()` |
| `scene.stop(node, fade)`, `scene.isPlaying(node, "Run")`, `scene.finished(node, "Jump")` | `finished` is true in the frame in which an animation with `.once()` ends |
| `scene.cue(fox, "Run", 0.35, "step")`, `scene.happened(node, "step")` | Sounds and effects at a moment of an animation |
| `scene.takeMotion(node)` | How far an animation with `.rootMotion()` walked since the last call |
| `scene.findIn(node, "Hand_R")` | Any part or bone, as an ordinary node. Things with `.parent(hand)` follow it. `setPoses` on bones makes a ragdoll |
| `scene.reach(hand, point, bend)`, `scene.aim(head, point, forward, share)` | Hands on handles, feet on stairs, heads that look at you. Call them after `advance` |
| `scene.morph(node, "smile", 0.8)` | Face shapes by name |
| `scene.setClip(node, "Run", seconds)`, `film.clip(node, "Run")` | An exact moment, for pictures and films |
| `scene.clipCount(fox)`, `scene.clipName(fox, i)`, `scene.clipLength(fox, "Run")` | What the file has |

Names of animations match without regard to upper and lower case, and `"Run"` finds `"Armature|Run"`. Files with Draco or meshopt compression, or with WebP or KTX2 pictures, give an error that says so.

## In a window

```silk
var w = try g.Window.open(a, "Hello", 1280, 720)
var orbit = g.Orbit.around(&scene.camera, { 0.0, 1.0, 0.0 })
while (w.next()) {
  if (w.pressed(.Escape)) w.close()
  w.steerOrbit(&mut orbit, &mut scene.camera)
  scene.advance(w.dt)
  try w.draw(&mut scene)
}
```

| Call | What it does |
| --- | --- |
| `w.next()` | Starts a frame. False when the window should close |
| `w.dt`, `w.time`, `w.width`, `w.height` | Seconds since the last frame and since the start, and the size in pixels, which `draw` follows by itself |
| `w.held(.KeyW)`, `w.pressed(.Space)`, `w.released(.Space)` | Keys, by their place on a US keyboard: is down, went down, went up in this frame |
| `w.buttonHeld(.Left)`, `w.buttonPressed(.Left)`, `w.buttonReleased(.Left)` | The same for the mouse |
| `w.mouse`, `w.mouseMove`, `w.wheel` | Where the mouse is in pixels, how far it moved and how many notches the wheel turned in this frame |
| `w.grabMouse(true)` | Hides the mouse and holds it in the window. Then only `mouseMove` goes on, without an edge |
| `w.events()` | Everything that happened in this frame, in order: `KeyDown KeyUp Text MouseMove MouseDown MouseUp Wheel Focus Resize Close` |
| `w.cursor(.PointingHand)`, `w.setTitle(text)`, `w.fullScreen(true)`, `w.resize(w, h)`, `w.close()` | The window itself. `w.stay()` answers `Close` with no |
| `w.steerOrbit(&mut orbit, &mut camera)`, `w.steerFly(&mut fly, &mut camera)` | Ready-made cameras. `Orbit.around(&camera, target)` circles a thing, with `spin nearest farthest lowest highest smooth`. `Fly.with(&camera)` moves with W, A, S, D, E and Q |

`Orbit` and `Fly` know nothing about windows. Call their `turn`, `slide`, `zoom` and `apply` with your own numbers for touch screens or recorded paths. What is under the mouse: `scene.pick(w.mouse.x / width, w.mouse.y / height, width / height)`.

To leave room for a sidebar, `camera.within(0.25, 0.0, 0.75, 1.0)` keeps the view in that part of the picture: left, top, width and height from 0 to 1. The scene goes on behind the rest. For whole [Loom](../loom/) views next to a scene or on a screen inside it, see [loom3d](../loom3d/).

Windows open on macOS (Apple silicon) and on Linux, with X11 or with Wayland through XWayland. Programs need no extra build steps or link flags for them. On a Retina screen `Window.open` and `resize` count in points, while `w.width`, `w.height` and the mouse count in pixels. `w.scale` is the number of pixels per point.

## How fast is it

`renderer.measure(true)` times the parts of every frame on the GPU, and `renderer.costsOfFrame()` tells them by name: `shadows`, `depth`, `occlusion`, `surfaces`, `fog` and so on. In a window the renderer is `w.renderer`. The same table for a scene of the gallery:

```sh
silk run --target gallery -O3 -- street neon speed 1920 1080 100
```

Milliseconds for a live frame at 1920x1080 with everything on, on the virtual Apple GPU of GitHub's macOS runners, December 2026. A real Mac has not been measured.

| Scene of the gallery | Every pixel | `scale = 0.67` |
| --- | --- | --- |
| `temple golden` | 17.5 | 9.9 |
| `camp night` | 22.7 | 12.9 |
| `materials studio` | 30.0 | 15.8 |
| `street neon` | 43.6 | 21.7 |

What costs the most, and how to get it back: `scene.effects.scale = 0.67` draws live frames with less than half of the pixels, and earlier frames fill in the rest. It looks nearly the same, and on a Retina or 4K screen it is the first thing to try. Still pictures and films always draw every pixel. `scene.effects.quality` goes from `.Low` to `.Ultra`. Lamps with `.shadows(false)` are much cheaper than those with shadows. `scene.fog.shafts = 0.0` keeps fog but leaves out the light in the air.

## Menus and scores

`scene.overlay(texture, quads)` draws rectangles over the finished picture, in pixels from the top left and in the order of the calls. Like lines they last for one frame, and they are also in what `savePng` writes. Their colours come out exactly as given, because exposure, bloom and grading are done before.

```silk
var panel: [1]g.Quad = { { .x = 24.0, .y = 24.0, .width = 300.0, .height = 80.0, .rgba = 0x101418c0, .radius = 14.0 } }
scene.overlay(g.Texture.none(), panel)
```

A `Quad` has `x y width height`, the part of the texture `uMin vMin uMax vMax` from 0 to 1, where all zeros mean all of it, `rgba` as 0xRRGGBBAA, which multiplies the texture, and the `radius` of its corners.

## In a loop of your own

`g.savePng` opens a renderer for each picture. For many pictures, or to show them somewhere else, keep one:

```silk
var renderer = try g.Renderer.open(a, 1280, 720, {})
scene.advance(dt)
try renderer.render(&mut scene, false)  // false for live frames, true to average a still picture
var picture = try renderer.read()        // RGBA pixels, when you need them
try picture.savePng(a, "frame.png")
```

`renderer.cut()` forgets the frames before, after a jump of the camera. `renderer.stats` counts draws, copies, triangles, lights and views. A shadow is drawn again only when something in it changed, so lamps over things that stand still cost little. Something translucent in the sun needs four more pictures, as fine as those of the shadow with `.High` and half as fine otherwise. With everything needed to draw them they take about 390 MB on the GPU with `.High` and `.Ultra`, and 100 MB with `.Medium`. They are drawn again when something translucent moves, and while time goes on when it has a shader of its own, which costs about as much as drawing it three times, and every pixel near its shadow costs a little more. Scenes without it pay nothing. `scene.effects.quality` decides how many lamps can have shadows: 1, 2, 4 or 10 point lights, or six times as many spots.

## What the renderer does

Clustered lights without a fixed limit, sun shadows in four cascades that take the colour of translucent cloth, soft shadows for the lamps that matter most in the picture, image based light from the sky, screen-space reflections with a fallback to the sky, ambient occlusion with one bounce of light, or global illumination from ray-traced light probes, meshes with clusters of triangles that the GPU picks by their error and by what hides them, volumetric fog, refraction through rough and tinted glass, temporal antialiasing, depth of field, motion blur, bloom, automatic exposure and film-like tone mapping (AgX, ACES or neutral).

![A temple at golden hour](pictures/golden-temple.jpg)

## Mirage

![A traveler in red at the foot of a ruined stair beneath a veiled colossus](pictures/mirage.jpg)

Follow a stream through a rock passage to a traveler at the foot of a ruined stair. The camera climbs past the columns as daylight fades and stones lift from the gorge. Press **1** to keep the sunlight and turn off the supernatural effects.

| The shallows | The GPU's pieces on the left | The ascent |
|---|---|---|
| ![Shafts of sunlight falling across the shallow stream](pictures/mirage-stream.jpg) | ![The dense geometry of the pass and sanctuary](pictures/mirage-pieces.jpg) | ![The veiled guardian in the fading light](pictures/mirage-awake.jpg) |

Use the [Silk release this repository builds with](../README.md#quick-start). From the repository root:

```sh
sh gpu/prepare.sh
cd gfx3d/showcase
sh fetch.sh mirage                              # about 299 MB, once
silk run --target mirage                        # 36-second loop in a window
silk run --target mirage -- 3 stream.png 1920 1080 12
silk run --target mirage -- 20 shrine.png 1440 810 12
silk run --target mirage -- 10 pieces.png 1440 810 6 1
silk run --target mirage -- 35 guardian.png 1920 1080 12
silk run --target mirage -- film build/frames 1920 1080
silk run --target mirage -- split build/split 1920 1080
ffmpeg -framerate 24 -i build/frames/%05d.png -pix_fmt yuv420p mirage.mp4
ffmpeg -framerate 24 -i build/split/%05d.png -pix_fmt yuv420p mirage-split.mp4
```

In the window use **W A S D** or the right mouse button to take over the camera, **Space** to restart the shot, **2** for the split view, **3** for bounced light, **4** for the canyon light shafts, **F** for full screen and **Escape** to leave. For a picture, the arguments are seconds, file, width, height, samples and optionally `1` for pieces, `2` for triangles or `3` for detail levels.

Both `film` and `split` write 864 numbered PNGs at 24 fps to a new or empty folder. `film` keeps the lit view throughout. In `split`, the GPU's pieces wipe in from the left at 5 seconds, cover half the picture from 6 to 11.5 seconds, then slide away by 12.5 seconds, before the camera tilts up.

[The ravine](showcase/ravine.silk) uses eight rock scans and a statue, about 2.75 million triangles before placing copies. Each glTF model goes through `scene.makeDense` once per launch. Silk generates the [streambed and shale chips](showcase/sandstone.silk), [worn steps and fluted columns](showcase/sanctuary.silk) and [guardian's collar and sun disc](showcase/regalia.silk) and caches their dense meshes in `build/`.

The [camera](showcase/mirage.silk) follows the same path in the window, stills and film. As it climbs, focus settles on the guardian's eye. Press **2** here to inspect the raised metalwork. The relief is geometry; the [patina shader](showcase/patina.wgsl) adds the pitting, tarnish and dust.

The [stream shader](showcase/stream.wgsl) traces reflections and refraction against the depth of the rendered scene. Look down to see the stones through the ripples, or along the water to see the gorge reflected in it. Reflections outside the picture fall back to the light probes and sky. The farther light travels through water, the more red it loses. The banks and stones darken at the waterline.

Watch the dust just above the stream as it drifts across a gap between the cliffs. The [light shafts](showcase/shafts.wgsl) and individual dust particles use the same sun shadow maps as the rocks. The shader samples the dusty air along each view ray, stopping at the first solid surface or the edge of the pass. Press **4** to see the particles alone against the ordinary height fog.

The [asset manifest](showcase/mirage-assets.txt) pins the files from [Poly Haven (CC0)](https://polyhaven.com/license):

- [Gothic Statue](https://polyhaven.com/a/gothic_statue) by Benny Weimer and [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda and Jarod Guest.
- Namaqualand [Cliff 01](https://polyhaven.com/a/namaqualand_cliff_01), [Cliff 02](https://polyhaven.com/a/namaqualand_cliff_02), [Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02), [04](https://polyhaven.com/a/namaqualand_boulder_04), [05](https://polyhaven.com/a/namaqualand_boulder_05) and [Mountainside](https://polyhaven.com/a/mountainside) by Jenelle van Heerden, Dario Barresi, Rico Cilliers and Greg Zaal.
- [Sand Rocks Small 01](https://polyhaven.com/a/sand_rocks_small_01) and [Coast Land Rocks 02](https://polyhaven.com/a/coast_land_rocks_02) by Rob Tuytel and Rico Cilliers, [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) and [Rock 08](https://polyhaven.com/a/rock_08) by Rob Tuytel and [Red Sand](https://polyhaven.com/a/red_sand) by Rohit Seervi.

## Sentinel

![The Bayon lion, with the selected detail levels on the left and lit stone on the right](pictures/sentinel.jpg)

[Sentinel](showcase/sentinel.silk) moves a 42 mm camera from a distant view of the [Bayon lion at the Musée Guimet](https://threedscans.com/uncategorized/lion/) to one carved eye in 25 seconds. The source is Oliver Laric's Three D Scans archive. The conversion keeps all 1,500,006 triangles. Only the lion uses dense geometry, so the numbers describe the sculpture alone. Watch the fraction of full-detail clusters rise even as the body leaves the frame and the total triangle count falls.

After the [Mirage setup](#mirage), from `gfx3d/showcase`, with Python 3, Pillow and FFmpeg:

```sh
python3 lion.py
silk run --target sentinel -- build/sentinel-frames > build/Sentinel.csv
python3 sentinel.py build/sentinel-frames build/Sentinel.csv build/Sentinel.mp4
```

The first command fetches the scan and checks its digest. The second builds the dense mesh on first use, renders 600 frames at 1080p into an empty folder and prints one row of GPU readings per frame. Pass `24` after the folder for one proof frame per second instead. The last command needs the full sequence: it adds the labels and counters from the CSV and encodes the film at 24 fps. The split and the geometry colors are drawn by gfx3d.

## Inversion

![The Bayon lion and its solar crown above a processional road](pictures/inversion.jpg)

[Inversion](showcase/inversion.silk) starts at the carved eye and pulls back in one 42-second shot. The camera drops through a colonnade, passes a traveler in red, then rolls as a second kingdom descends. The stone comes from the [Mirage](#mirage) rock scans and [Sentinel](#sentinel) lion. The [citadel](showcase/citadel.silk) uses 1,750 instances of the same 1,500,006-triangle scan, not 1,750 copies in memory.

From `gfx3d/showcase`, with Python 3, Pillow and FFmpeg:

```sh
sh fetch.sh mirage
python3 lion.py
silk run --target inversion -- film build/inversion-frames > build/Inversion.csv
python3 inversion.py build/inversion-frames build/Inversion.csv build/Inversion.mp4
silk run --target inversion -- split build/inversion-debug > build/Inversion-Split.csv
python3 inversion.py build/inversion-debug build/Inversion-Split.csv build/Inversion-Split.mp4
```

Use empty frame folders. Each cut produces 1,008 frames at 1920 × 960 and 24 fps. To scout the shot, append `24` after the folder in either `silk run` command for one frame per second. The encoder expects the full sequence.

In `split`, the GPU colors individual triangles, then detail levels (orange at source resolution, blue at the coarsest level), then cluster IDs during the roll. The first counter is the source triangle count for the lions alone. The other three cover **all** dense geometry selected for the camera: triangles, clusters and the percentage of clusters at source resolution. Shadow passes and ordinary meshes are excluded. The Python step adds the labels and counters using the matching CSV row; it doesn't generate the geometry views.

## Vespers

![Wind lifting a silk curtain in a carved stone window above a mountain valley](pictures/vespers.jpg)

[Vespers](showcase/vespers.silk) opens on a single petal. Over 35 seconds the camera pulls back past a row of rosettes and through the curtains, then holds still for the last 4½ seconds. The portrait shot frames one arch; the wide shot reveals all three.

The [stonework](showcase/tracery.silk) uses one 506,880-triangle rosette in 144 places. Watch the same carving on the way out in `wide split`: the left half shows individual triangles first, then the level of detail selected by the GPU. Orange means source resolution; blue means coarse. The counters cover dense geometry selected for the camera, not shadows or ordinary meshes. The encoder adds labels and numbers from the CSV, not the debug colors.

The two light [curtains](showcase/curtains.silk) use the cloth solver and wind field from [One Thread](#one-thread). Each is pinned at the top and at its tieback. The heavier outer drapes stay still. The first run caches the cloth motion and stone meshes in `build/`.

From `gfx3d/showcase` after `sh gpu/prepare.sh` at the repository root, with FFmpeg and Python 3 with Pillow:

```sh
sh fetch.sh vespers
mkdir -p build
silk run --target vespers -- portrait film build/vespers-portrait > build/Vespers-Portrait.csv
ffmpeg -framerate 24 -i build/vespers-portrait/%05d.png -c:v libx264 -crf 15 -preset fast -vf scale=out_color_matrix=bt709 -pix_fmt yuv420p -colorspace bt709 -movflags +faststart build/Vespers-Portrait.mp4
silk run --target vespers -- wide film build/vespers-wide > build/Vespers.csv
python3 vespers.py build/vespers-wide build/Vespers.csv build/Vespers.mp4
silk run --target vespers -- wide split build/vespers-debug > build/Vespers-Split.csv
python3 vespers.py build/vespers-debug build/Vespers-Split.csv build/Vespers-Split.mp4
```

Use a fresh frame folder for each take. Each produces 840 frames at 24 fps, 1080 × 1920 or 1920 × 1080. To preview a single frame, append a stride and a starting frame, for example `840 780` for the view at 32.5 seconds. The encoders need the full sequence.

The [asset list](showcase/vespers-assets.txt) includes Poly Haven's [Gothic Statue](https://polyhaven.com/a/gothic_statue) and [Rock 08](https://polyhaven.com/a/rock_08) maps (CC0). The distant valley is a [mountain photograph from Unsplash](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) with a haze shader.

## One Thread

![Silks in a dyers' courtyard, with the sun behind them](pictures/one-thread-silks.jpg)

A film of 36 seconds in a single shot. It begins among red and gold hills, which turn out to be the threads of a silk. The camera backs away from it into a courtyard full of wet silks, where each one throws its colour on the floor and the walls, until a gust lifts them all.

| Among the threads | The weave | The gust |
|---|---|---|
| ![Hills of twisted fibres](pictures/one-thread-hills.jpg) | ![Red and gold threads over and under each other](pictures/one-thread-weave.jpg) | ![All silks in the air](pictures/one-thread-gust.jpg) |

It shows most of what is described above in one place: [dense meshes](#meshes-with-millions-of-triangles) for threads, walls and floor, [light that bounces](#light-that-bounces), sunlight through cloth, woven materials, shaders of its own and a film with motion blur. The source is in [showcase](showcase/).

```sh
sh gpu/prepare.sh                      # once, at the repository root
cd gfx3d/showcase
sh fetch.sh                            # once: 70 MB of models and textures
silk run --target showcase             # plays it in a window, which opens after a few minutes on the first start
silk run --target showcase -- picture 26 gust.png 1920 1080 8
silk run --target showcase -- film frames 1280 720 4
```

`film` goes on where it stopped and keeps the pictures that are in the folder already, so take a new folder for another size or more samples.

In the window, W A S D or the right mouse button lets you walk around once the courtyard is there, and Space goes back to the film. 1 turns bounced light in the courtyard off and on, 2 shows the pieces of the dense meshes.

The models of tools, pots and plants and the textures of stone, wood and plaster come from [Poly Haven](https://polyhaven.com) and are CC0. [assets.txt](showcase/assets.txt) lists every file. The building, the threads and the silks are built when the program starts for the first time, and the silks are simulated then, too.

## Not there yet

The Mirage, Sentinel, Inversion and Vespers pictures were drawn on Metal. The other pictures above were drawn by a software GPU. Frame times on real graphics cards have not been measured.

## Checks

```sh
silk task graphics gfx3d               # from the repository root, needs the WebGPU library
python3 gfx3d/embed.py                 # after a change to shaders/*.wgsl
```

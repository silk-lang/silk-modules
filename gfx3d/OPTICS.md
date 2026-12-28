# Glass and colored liquid

For a 4 mm pane, give the box and its material the same thickness. Put an
opaque object with some pattern or contrast behind it to see the displacement.

```silk
import gfx3d as g

fn pane(scene: &mut g.Scene) -> Result<g.Node, g.Error> {
  var wall = g.Optics.glass(0.004)
  var surface = try wall.material()
  return .Ok(scene.add(g.box(0.6, 0.4, wall.thickness), surface).node)
}
```

`thickness` is the distance **perpendicular to the surface**, in metres. The
renderer doesn't measure the mesh, follow an exit face or update this number
when you stretch an object. Choose a representative depth for a rounded or
moving shape. The [tumbler example](optics_example/README.md) uses the same
material API on a static shape and a replayed liquid surface.

## Set a color at a known depth

This sample passes 84% of red, 10% of green and 4.5% of blue light through
40 mm at normal incidence, before surface reflections. The block is 60 mm
deep. Aim a ray straight at its front in an otherwise empty scene.

```silk
fn sample(scene: &mut g.Scene) -> Result<g.LightPath, g.Error> {
  var dye = g.Optics.water(0.060).absorption(g.Color.linear(0.84, 0.10, 0.045), 0.040)
  dye.ior = 1.345
  dye.roughness = 0.025
  var surface = try dye.material()
  scene.add(g.box(0.6, 0.4, dye.thickness), surface)

  var ray = g.Ray.new({ 0.0, 0.0, 2.0 }, g.Vec3.forward())
  if let .Some(hit) = scene.raycast(ray) {
    return dye.path(ray.dir, hit.normal)
  }
  return .Err(.Image("ray missed the sample"))
}
```

The returned `distance` is 0.060 m. Expect `transmission` near
`(0.7699, 0.03162, 0.00955)` in **linear RGB**, not display codes. For a
color from text, `g.Color.parse` converts sRGB to linear and returns `.None`
on invalid input. Use `g.Color.linear` for measured transmission fractions.

| `Optics` field | Glass / water defaults | Finite inclusive range |
| --- | --- | --- |
| `thickness` | required | 0–1000 m |
| `ior` | 1.5 / 1.33 | 1.01–4, relative to air |
| `roughness` | 0 / 0.05 | 0–1 |
| `tint` | white | 0–1 per linear RGB channel |
| `distance` | 1 m | 0.000001–1000 m, reference for `tint` |

`absorption(tint, distance)` returns a copy. Both `material()` and `path()`
check all five fields; `try dye.validate()` checks them without building
either result. On `.Err(.Image(reason))`, show `reason` or `error.message()`,
fix the named input and retry. For example, clear the dye by setting `tint`
to white, **not** by setting `distance` to zero. Build a valid `surface`
before `scene.edit(node).material(surface)` to keep a bad edit out of the scene.
As with any `Scene` edit, check `scene.problem()` for a separate scene error
such as an invalid node or failed allocation before relying on the result.

These descriptors, paths and materials are values and need no allocator.
`Scene` stores its own copy with its existing allocator. `scene.materialOf(node)`
returns an optional copy; editing that copy alone doesn't change the scene.
For `Timeline.material`, use two checked slab materials to interpolate the
optical properties. Keep the same material model across a transition.

## Read a light path

`path(incident, normal)` takes two finite, nonzero world-space directions;
it normalizes both. Point `incident` from the eye toward the entry point and
the normal out toward air. Grazing incidence is valid. A ray pointing out of
the material is an error: this model has no immersed viewer or internal bounce.

- `reflected` and `inside` are unit directions at the first interface.
- `distance` is the distance along `inside`: normal thickness divided by
  `sqrt(1 - (1 - cos²(incidence)) / ior²)` from Snell's law.
- `hit.point.add(path.exitOffset)` estimates the exit on a parallel back
  plane. The outgoing direction in air is parallel to `incident`.
- `transmission` is bulk absorption only: `tint` raised per channel to
  `path.distance / dye.distance`. Zero travel passes white; a zero tint
  channel passes nothing over any positive path. Very dark results can
  underflow to zero. Neither Fresnel reflection nor roughness is included.

For two independent single passes multiply `first.transmission.mul(second.transmission)`.
Two half-depths of the same medium at the same angle give one full depth.
This comparison ignores interface losses and is not a way to render stacked
glass. To approximate their combined absorption on screen, use one equivalent
slab or arrange a cutaway so both surfaces are visible separately.

## What the renderer draws

Interactive frames, stills and [film capture](EXPOSURE.md) use the same
raster model. It projects the estimated exit into a snapshot of the opaque
scene, blurs that sample with roughness, and blends toward the environment
at the screen edge. This snapshot precedes **all** glass and particles.
More samples smooth edges and noise; they cannot show another transparent
layer in the snapshot or produce a curved exit, caustic or nested refraction.
Shadows approximate the amount blocked using luminance and angle. Bounced-light
probe rays skip glass. For a measurement compare clear and dyed slabs against
a uniform opaque backdrop in linear light rather than reading a PNG pixel.

Both checked constructors produce a white base with transmission 1, so the
dye is applied once. Surface reflections still contribute, even at zero
thickness. Extra base, vertex or texture color can tint the result again;
lowering alpha blends the surface rather than changing its optical depth.
Use the descriptor to change the material and validate again. Direct edits
to `Material` bypass these checks.

Existing `g.glass()` and `g.water()` keep their original look. They use an
authored travel length rather than the angle-dependent slab distance;
`g.water()` also starts blue with transmission 0.9. Keep those presets for
old scenes and opt into `Optics` when thickness and attenuation matter.

## Check the model

From `gfx3d`, with Silk on `PATH`, run the CPU fixtures without a window or
GPU. For the render fixtures, first [prepare Dawn](README.md) and set `SILK_DAWN`.

```sh
for backend in direct llvm; do
  silk test --backend="$backend" -O3 -- --no-cache --filter=optics_tests
  /usr/bin/time -l .silk-cache/out/unit --no-cache --filter=optics_tests
  .silk-cache/out/unit --no-cache --filter=material_render_tests
done
```

On an Apple M1 Max (macOS arm64, Silk 11966), the six CPU tests took under
1 ms per warm executable, below 3 MB peak RSS, with no output files. The
analytic checks use a 0.00002 absolute tolerance. The Metal tests compare
dyed and clear samples within 0.01 and check the projected exit separately.
Use `-v` instead of `-l` for GNU `time` on Linux.

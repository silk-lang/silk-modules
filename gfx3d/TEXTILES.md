# Set the weave of a fabric

Start with `silk`, `satin` or `chiffon`. Look at the highlight from one side, then move the light behind the cloth. The angle of the threads changes the first view. The tint of transmitted light changes the second.

For a complete render, follow the [pleated lamp example](fabric_example/README.md). It generates the geometry, lighting and camera. No simulation or input files are needed.

## Turn the weave

Use a shape with UVs in metres, such as a mesh made with `Geometry.sheet`. The material is a value: keep the original if you want to compare looks.

```silk
import gfx3d as g

fn hang(scene: &mut g.Scene, mesh: g.Shape) -> Result<g.Node, g.TextileError> {
  var fabric = g.silk("#e47e3d")
  var cloth = try fabric.textile({ .threads = 1800, .angle = g.deg(30) })
  return .Ok(scene.add(mesh, cloth).node)
}
```

The warp starts along **+V**, down the columns of a sheet. The weft starts along **+U**, across the rows. Positive angles turn the warp toward +U. `g.deg` converts degrees to radians. Set `.threads = fabric.weave.threads` to keep the preset scale when changing only the angle.

The cloth needs a stable coordinate system. Give `Geometry.sheet` the **unfolded** width and height in metres, not the current bounding box. Keep those dimensions and row/column order fixed as you move the vertices. A pleat or a wrinkle then moves the highlights without sliding the pattern across the cloth. `finer` changes geometry, not thread count. For an imported mesh, supply valid UVs and tangents. The material cannot check these before it is attached to the mesh.

## Light through the fabric

```silk
fn backlit(fabric: g.Material) -> Result<g.Material, g.TextileError> {
  var style: g.Textile = {
    .threads = 1800, .angle = g.deg(45), .sheen = .Some(0.08),
    .tint = .Some(g.Color.of("#c0ecff")), .edge = 0.25,
  }
  return fabric.translucent(0.4).textile(style)
}
```

The existing `translucent` sets how much light comes through the fabric. The new `tint` multiplies that light in linear RGB, on top of the thread and base colors. It does not replace the color of the reflected light. A black tint blocks the transmitted component; it does not close chiffon’s holes. Use `g.Color.of` for an sRGB swatch or `g.Color.linear` for known multipliers. For a clear, refracting volume use [optics](OPTICS.md) instead.

| Control | Default | Meaning and bounds |
|---|---|---|
| `threads` | Required | 1–100000 threads per metre. Doubling density halves the spacing. |
| `angle` | 0 | −2π to 2π radians around the UV origin. |
| `sheen` | `.None` | Keep `weave.gloss`; `.Some(0)` through `.Some(1)` sets the thread reflection strength. This is not the ordinary surface `Material.sheen` lobe. |
| `tint` | `.None` | White multiplier. `.Some(color)` takes three linear channels, each 0–1. |
| `edge` | 0 | 0–1, soft extra light at grazing views. No new strands, holes or silhouette geometry. |
| `translucent(amount)` | Keep preset | 0–1, light through a thin sheet. Zero disables the transmitted component. |

All bounds are inclusive and numeric controls must be finite. Each `textile` call sets the density, angle, edge and tint afresh; omitting sheen preserves the input gloss. The presets start at 9000 threads/m, gloss 0.05 and translucency 0.12 for silk, 7000 / 0.10 / 0.08 for satin, and 4000 / 0.05 / 0.45 for chiffon. Chiffon also has 50% open area. The existing `repeat` and `offset` still affect weave coordinates as well as textures. Keep repeat at `(1, 1)` and offset at `(0, 0)` for the stated spacing and origin.

## Animate the same material

```silk
fn change(timeline: &mut g.Timeline, node: g.Node) -> Result<bool, g.TextileError> {
  var start = g.satin("#b36947")
  var end = try backlit(start)
  timeline.material(node, start, end).lasts(2.0).ease(.Linear)
  return .Ok(true)
}
```

`Material.lerp` interpolates the weave and finish when at least one endpoint uses `textile` and both are compatible, lit, non-projected woven materials without glass transmission. The angle follows the signed values you give, not the shortest arc: go from 0 to 2π for one turn. Progress outside the interval holds the nearest endpoint. For a stable transition, keep texture handles, blend mode, shader and mesh UVs the same. These are not interpolated. Two legacy materials still switch their weave at halfway.

## Errors, ownership and limits

`Material.textile(style: Textile) -> Result<Material, TextileError>` copies a small value without allocating. If an edit fails, use `problem.message()` and retry on the same source. A zero or missing density gives `.Threads`; change it to the preset density. An angle of `45` is out of range; use `g.deg(45)`. Set thin transmission with `translucent`, not `transmission`. Use a lit surface rather than `unlit` or `triplanar`.

Existing `material(...).woven(Weave.new(...))` inputs work too. The input must have positive thread density. The checked path accepts flat weaves, not upright pile such as velvet. For a custom weave use linear warp and weft colors in 0–1, widths of 0.01–1.57 radians, creases 0–4, grain 0–2, and share, sheer, chalk, bow and gloss in 0–1. Existing unchecked constructors and direct field edits remain available; recheck after edits by calling `textile` before attaching the result. If you attach a material with a custom surface shader, that shader remains responsible for its own changes to the surface.

**Close-ups:** The original presets alone still use the legacy shading path. At high magnification, full-strength grain can produce bright specks in transmitted light. Use `var cloth = try fabric.textile({ .threads = fabric.weave.threads })` on a fresh preset to keep its scale and gloss while opting into the nonnegative thread-color guard. For a macro animation, use the checked path at both endpoints.

`Scene.add` and `scene.edit(node).material(...)` take copies. Reuse the material value freely, but use texture and shader handles only with their owning scene. Check `scene.problem()` after scene edits; it reports scene and allocation errors separately from the checked style. Keep the caller’s allocator alive until the scene, mesh owners and timeline drop.

The mesh renderer filters thread detail as pixels cover more yarns. This is a shading approximation, not strand simulation. Edge light stays inside the projected shape. Tint affects direct light through the viewed fabric and back-side environment lighting, **not** the projected sun-shadow map, lamp shadows or indirect-light probes. Local lamp shadows can block a second layer completely. Chiffon uses sampled coverage; average several samples for stills and motion. Neither tint nor edge adds geometry or a render pass. A densely tessellated or simulated sheet still pays its own mesh cost.

Existing calls need no changes. Rebuild the library and embedded shaders together; packed material data is internal and should not be saved between builds. The material buffer grows by 32 bytes per entry, not per vertex. For a CPU check, run `silk test --backend=direct -O3 -- --no-cache --filter=textile_tests` in `gfx3d`, then repeat with `--backend=llvm`. For a visual and timing comparison, use the lamp’s `macro` command at 0° and 45°, then time its `motion` command with a fresh output prefix as described in the example.

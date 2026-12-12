# SVG in Vel

The static CPU renderer takes SVG source and writes a premultiplied pixel buffer. It uses [CSS](../css/) for the cascade and color parsing, and [graphics](../graphics/) for geometry, compositing, math and PNG output. It does all rendering locally, without fetching resources or running scripts.

![Last crossing, the input to the rendering example](illustration.svg)

From the repository root, run `vel task render svg` to turn [illustration.svg](illustration.svg) into `build/illustration.png`. [render.vel](render.vel) shows the whole pipeline including file I/O and PNG encoding. The example uses gradient stops, quadratic curves and reflected controls, relative path commands, transforms, CSS classes and repeated local symbols.

## Using the renderer

```vel
import svg

fn main() -> i32 {
  pixels: [4096]u32 = {};
  doc: str = "<svg viewBox='0 0 16 16'><circle cx='8' cy='8' r='7' fill='#236bc8'/></svg>";
  if (!svg.render(doc, 64, 64, pixels[..])) return 1;
  if (pixels[32*64+32] != 0x236bc8ff) return 2;
  return 0;
}
```

- `render(source, width, height, pixels)` requires exactly `width * height` words and positive dimensions. It clears the surface and renders left to right, top to bottom. A word packs premultiplied channels as `0xRRGGBBAA`. Discard the buffer on failure.
- `renderWithAllocator(a, source, width, height, pixels)` accepts a Vel `AllocRef` for temporary storage. The convenience function uses the system allocator.
- `parsePath(d, &mut path)` clears a `Vec<svg.Segment>` and records absolute geometry. The result gives `complete`, byte `offset` and `limited`. Malformed commands preserve earlier complete tuples. Storage exhaustion or the segment limit sets `limited`.
- `rectangle`, `ellipse` and `points` also populate a reusable path. `transform`, `viewBox`, `aspectRatio` and `viewport` handle coordinate systems. `flatten` converts curves to user-space vertices with a caller-selected tolerance.
- `fillPath(a, path.asSlice(), transform, rgba, evenOdd, width, height, pixels)` composites a filled path onto an existing surface. Pass a premultiplied color. The [font integration](../fonts/) can build paths from glyph outlines.

## Coverage

| Area | Supported |
| --- | --- |
| Geometry | All absolute and relative SVG path commands, implicit repetitions, compact arc flags, smooth controls, rounded rectangles, circles, ellipses, lines, polylines and polygons |
| Coordinates | Root viewBox and preserveAspectRatio, matrix, translate, scale, rotate, skewX and skewY, percentages and common absolute length units |
| Structure | Groups, links as containers, local use references including forward references, defs, display, visibility and isolated opacity |
| Style | Presentation attributes, inline declarations, embedded stylesheets, inherited currentColor, solid CSS colors, fill and stroke opacity |
| Paint | Nonzero and even-odd fill, butt, square and round caps, miter, bevel and round joins, dash arrays and offsets |
| Gradients | Linear and two-circle radial, local href templates, object or user coordinates, gradientTransform, pad, repeat and reflect |

The renderer flattens curves at 1/8 device pixel tolerance. Scan conversion intersects four horizontal cuts per pixel and integrates horizontal span lengths. It evaluates winding before coverage and applies source-over compositing once for each fill and stroke.

### Scope and limits

Use this for controlled static artwork. The reader accepts a subset of XML with quoted attributes. It rejects DTDs, skips comments and processing instructions, and does no entity expansion or namespace resolution. The caller sets the output viewport. Without a viewBox, one user unit maps to one pixel. Unsupported elements are skipped.

Nested SVG viewports, text, images, clip paths, masks, filters, patterns, markers, animation and external resources are outside this port. It implements a subset of the original CSS, length and gradient rules. Object bounds and dash positions use flattened geometry. Extreme coordinates, tangential radial gradients and closed dashed seams can differ from Silk.

Limits include 64 nested elements including use expansion, 262,144 elements or visits, 128 matched declarations per subject, 64 gradient stops, 16 gradient templates, 64 dash lengths and 1,048,576 segments, vertices or edges per path. Opacity isolation allocates a surface per active translucent layer. Restrict dimensions and input complexity when embedding.

## Verification and benchmarks

```sh
vel task check svg both
vel task optimized svg both
vel task bench svg both
vel task render svg both
```

[tests.vel](tests.vel) checks parsing and rendering behavior plus 26 reference cases at their declared dimensions. The entire Silk `own` suite contributes 14 SVG pairs and a literal 4×4 RGBA oracle. Eleven additional pairs cover gradients from the `painting` suite. Comparisons require exact output across every pixel. Run from the repository root so the test can read the fixtures.

[bench.vel](bench.vel) ports the Silk iconset generator with seed 7. It prepares 128 distinct 32×32 documents, warms up once, then times eight batches of XML parsing, style resolution, path construction and rasterization. Source generation, checksum verification and PNG encoding are outside the timed interval. Compare the printed nanoseconds per icon and checksum across backends.

## Sources

Adapted from [silk-lang/modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib), especially `svg/modules/src/{used_geometry,used_paints,vector_path}.silk`, `graphics/modules/geometry/src/{numeric,svg,shapes,arcs}.silk`, `graphics/modules/vector/src/paint.silk` and `svg/src/bench_geometry.silk`. The XML reader and scanline backend are Vel implementations. Fixtures come from `svg/modules/tests/fixtures/{own,painting}`. The [MIT](LICENSE-MIT) and [Apache](LICENSE-APACHE) files are copied from the original SVG library.

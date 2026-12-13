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
| Coordinates | Root and nested viewBox and preserveAspectRatio, matrix, translate, scale, rotate, skewX and skewY, percentages and common absolute length units |
| Structure | Groups, links, switch with requiredExtensions, local use and symbol instances, defs, display, visibility, viewport overflow and isolated opacity |
| Style | Presentation attributes, inline declarations, embedded stylesheets, inherited currentColor, solid CSS colors, fill and stroke opacity |
| Paint | Nonzero and even-odd fill, butt, square and round caps, miter, bevel and round joins, dash arrays and offsets, repeating pattern fills and strokes |
| Images | Embedded PNG, JPEG and SVG data URLs, orientation, aspect ratio, nearest, bilinear and pixelated sampling |
| Gradients | Linear and two-circle radial, local href templates, object or user coordinates, gradientTransform, pad, repeat and reflect |
| Layers | Local clip paths and masks, object and user coordinates, alpha and luminance masks, add, intersect, exclude and subtract, isolation and all 16 CSS blend modes |
| Filters | Local URL chains, templates, named results, source and background images and alpha, gradient and solid paint inputs, primitive subregions, sRGB and linearRGB |
| Primitives | Flood, offset, merge, blend, composite including arithmetic, color matrix, component transfer, blur, drop shadow, morphology, convolution, displacement, tile, lighting, turbulence and feImage |
| CSS filter functions | blur, brightness, contrast, drop-shadow, grayscale, hue-rotate, invert, opacity, saturate and sepia |

The renderer flattens curves at 1/8 device pixel tolerance. Scan conversion intersects four horizontal cuts per pixel and integrates horizontal span lengths. It evaluates winding before coverage and applies source-over compositing once for each fill and stroke.

### Scope and limits

Use this for controlled static artwork. The reader accepts a subset of XML with quoted attributes. It rejects DTDs, skips comments and processing instructions, and does no entity expansion or namespace resolution. The caller sets the output viewport. Without a viewBox, one user unit maps to one pixel. Unsupported elements are skipped.

Text, markers, animation, GPU and external resources remain outside this port. Filter resolution resampling, CSS image masks, full use shadow styling and 3D transforms are also missing. Clip shapes composite separately, so overlapping antialiased edges can differ. For effects, rectangles use geometric bounds and other elements generally use the rendered pixel extent. Transformed regions use axis-aligned device bounds. Filter primitives read presentation attributes with limited inline style support. It implements a subset of the original CSS, length and gradient rules. Object bounds and dash positions use flattened geometry. Extreme coordinates, tangential radial gradients and closed dashed seams can differ from Silk.

[Images](images.vel) use the [codec](../codec) decoders. Embedded SVG documents have their own stylesheets and ID resolution. The loader accepts base64 and percent-encoded data, with limited support for CSS image orientation expressions. External resources are ignored. Patterns rasterize a single cell, repeat under shape coverage and support local templates, object and user coordinates, viewBox and affine patternTransform. Overflow copies, full template style inheritance and resource-local non-scaling strokes remain incomplete. Rotated image edges and pattern resampling can differ from Silk.

[Lighting and turbulence](../graphics/effects.vel) support distant, point and spot lights, diffuse and specular response, fractal noise and stitching. Convolution and lighting resample to kernelUnitLength grids when specified. feImage supports embedded data and local element references. Embedded image and pattern expansion is bounded to eight levels, pattern cells to 2²⁴ pixels and turbulence to 32 octaves.

Limits include 64 nested elements including use expansion, 262,144 elements or visits, 128 matched declarations per subject, 64 gradient stops, 16 gradient templates, 64 dash lengths and 1,048,576 segments, vertices or edges per path. A filter chain or mask list can contain 16 entries. Each URL filter allows 64 primitives, 16 templates, 256 convolution coefficients or transfer samples, and up to 2²⁶ retained result pixels. Layer isolation and effects allocate full viewport surfaces. Named filter results remain live until the URL filter finishes. Restrict dimensions and input complexity when embedding.

## Verification and benchmarks

```sh
vel task check svg both
vel task optimized svg both
vel task bench svg both
vel task render svg both
```

[tests.vel](tests.vel) checks parsing and rendering behavior plus 351 reference cases at their declared dimensions. The entire Silk `own` suite contributes 14 SVG pairs and a literal 4×4 RGBA oracle. Eleven additional pairs cover gradients from the `painting` suite. The remaining 325 cases include all 157 filter pairs, 81 images, nine patterns, 23 clipping, 32 masking, 18 compositing and five structure cases. These are reference comparisons, and passing one does not establish support for all behaviors of a feature. Comparisons require exact output across every pixel. The `.pairs` files in [fixtures](fixtures/) group the upstream SVG inputs and references by suite, retaining filenames and normalizing trailing whitespace. Run from the repository root so the test can read the fixtures.

[bench.vel](bench.vel) ports the Silk iconset generator with seed 7. It prepares 128 distinct 32×32 documents, warms up once, then times eight batches of XML parsing, style resolution, path construction and rasterization. Source generation, checksum verification and PNG encoding are outside the timed interval. Compare the printed nanoseconds per icon and checksum across backends.

## Sources

Adapted from [silk-lang/modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib), especially `svg/modules/src/{used_geometry,used_paints,vector_path}.silk`, `graphics/modules/geometry/src/{numeric,svg,shapes,arcs}.silk`, `graphics/modules/vector/src/paint.silk` and `svg/src/bench_geometry.silk`. The XML reader and scanline backend are Vel implementations. The layer and filter ports also draw on `svg/modules/filters/src` and `graphics/modules/vector/src/{filter,layer}.silk`. Fixtures come from `svg/modules/tests/fixtures`. The [MIT](LICENSE-MIT) and [Apache](LICENSE-APACHE) files are copied from the original SVG library.

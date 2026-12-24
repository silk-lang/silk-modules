# SVG in Silk

The CPU renderer takes SVG source and writes a premultiplied pixel buffer. It uses [CSS](../css/) for the cascade and color parsing, and [graphics](../graphics/) for geometry, compositing, math and PNG output. It does all rendering locally, without fetching resources or running scripts.

The [native render harness](render_harness/) reads SVG or compressed SVG files, resolves local resources and writes PNGs. Its comparison script checks 663 local upstream manifest cases, all passing on the direct and LLVM backends.

The [WebAssembly package](wasm/) renders documents at a chosen time from browser JavaScript or Node.

![Last crossing, the input to the rendering example](illustration.svg)

From the repository root, run `silk task render svg` to turn [illustration.svg](illustration.svg) into `build/illustration.png`. [render.silk](render.silk) shows the whole pipeline including file I/O and PNG encoding. The example uses gradient stops, quadratic curves and reflected controls, relative path commands, transforms, CSS classes and repeated local symbols.

## Using the renderer

```silk
import svg

fn main() -> i32 {
  var pixels: [4096]u32 = {}
  var doc: str = "<svg viewBox='0 0 16 16'><circle cx='8' cy='8' r='7' fill='#236bc8'/></svg>"
  if (!svg.render(doc, 64, 64, pixels[..])) return 1
  if (pixels[32*64+32] != 0x236bc8ff) return 2
  return 0
}
```

- `render(source, width, height, pixels)` requires exactly `width * height` words and positive dimensions. It clears the surface and renders left to right, top to bottom. A word packs premultiplied channels as `0xRRGGBBAA`. Discard the buffer on failure.
- `renderWithAllocator(a, source, width, height, pixels)` accepts a Silk `AllocRef` for temporary storage. The convenience function uses the system allocator.
- `parsePath(d, &mut path)` clears a `Vec<svg.Segment>` and records absolute geometry. The result gives `complete`, byte `offset` and `limited`. Malformed commands preserve earlier complete tuples. Storage exhaustion or the segment limit sets `limited`.
- `rectangle`, `ellipse` and `points` also populate a reusable path. `transform`, `viewBox`, `aspectRatio` and `viewport` handle coordinate systems. `flatten` converts curves to user-space vertices with a caller-selected tolerance.
- `fillPath(a, path.asSlice(), transform, rgba, evenOdd, width, height, pixels)` composites a filled path onto an existing surface. Pass a premultiplied color. The [font integration](../fonts/) can build paths from glyph outlines.

## Animation and host assets

Rendering defaults to a static image. Use `renderAtTime(a, source, width, height, pixels, faces, seconds)` or `recordAtTime(a, source, width, height, faces, seconds)` to sample an animation. Empty font slices are valid for graphics without text. [The sampler](animation.silk) returns an owned XML snapshot through `sampleAnimations(a, source, seconds)`. It updates opening tags, preserving source element indices. Static rendering does no timeline work.

- [SMIL timing](timing.silk) handles clock values, begin and end offsets, syncbase references, repeat counts, repeat duration, freeze, discrete, paced and spline interpolation. [Value handling](anim_value.silk) includes numbers, colors, points, matching path commands and transforms. The sampler accepts set, animate, animateColor and animateTransform, including local href targets.
- [Motion paths](motion.silk) support path data, mpath, key points, rotation and accumulation. [CSS keyframes](keyframes.silk) support shorthand and longhand animation properties, delays, fill modes, iteration counts, direction, steps, cubic Béziers and per-keyframe timing. Event dispatch, arbitrary CSS properties, full mathematical addition of mixed units, motion precision on tightly curved paths and general style precedence are incomplete. A values list is limited to 64 entries.
- [URL parsing](url.silk) exposes the [shared URL package](../web_url/) for callers resolving document references and registry keys. The caller controls registration and access.
- `AssetStore.make(a)` creates an explicit URL registry. `registerAsset(url, bytes, mediaType)` accepts up to 16 MiB per asset. Use `renderWithAssets(a, source, width, height, pixels, faces, &store)` or `recordWithAssets(a, source, width, height, faces, &store)`. [Resolution](resources.silk) embeds matching image, feImage and use URLs as data, capped at 64 MiB per snapshot. Only the original document has access to the registry. A nested SVG cannot request additional assets. External use fragments refer to IDs in the registered SVG. Paths are matched literally and the renderer never opens a file or network connection.

The render and record functions also accept [compressed SVG](compressed.silk) roots, including gzip with concatenated members and zlib. Embedded SVG data URLs use the same decoder. It accepts UTF-16 after decompression and limits each inflated document to 16 MiB.

Use `svg.decompressBounded` and `svg.images.dataBytesBounded` with the same remaining byte count to limit aggregate input across documents. Deduct any uncompressed root markup first. Successful calls deduct the size of the binary payload plus its inflated size if compressed. A failed call leaves the count unchanged. The regular rendering functions apply the per-document limit only. [Compression tests](compressed_tests.silk) cover both exact limits, malformed streams, optional gzip fields and embedded SVG references.

The lower-level XML `parse` function borrows the original bytes and requires plain markup. For namespace resolution, UTF-16, internal DTDs or attribute defaults, use the [XML compatibility package](xml_compatibility/). It has a separate rendering entry point and a W3C XML conformance runner.

## Source documents and instances

For document inspection, call [structure.build](structure.silk) with the allocator, markup, absolute base URL, options and a resolver. Its graph owns XML trees and URL data. Each occurrence records its source, light children, scope and shadow root. Links use `structure.NONE` for absence. The graph enforces combined occurrence depth, request, document, URL storage and resource byte limits. HTTP references and redirects must match the including document's origin. Secure external source trees have independent permissions from instances in the including document.

[FileSystem.make](resources_native.silk) accepts an allocator, a trusted normalized absolute directory and resource limits. Pass this optional resolver to the inspection APIs on Linux or macOS to load local files beneath that directory and data URLs. It rejects symlink descendants, encoded path separators and remote hosts.

[graph_styles.build](graph_styles.silk) takes the allocator, mutable graph, options, CSS media environment and resolver. It computes styles in each scope and extends the graph with referenced resources. The result retains the declaring document and URL base of each paint reference. Keep the corresponding graph for interpreting occurrence and URL indices. This inspection API is separate from the direct rendering entry points.

## Retained display lists

The [replay checks](raster_tests.silk) cover invalid handles, layer bounds,
clip reachability, mask modes and large coordinates. Replay requires paired
push and pop commands, valid edge and paint ranges, and at most 64 live
surfaces totaling at most 2²⁶ pixels. Each axis is limited to 2²⁴ pixels.
The recorder lowers embedded pictures and some effects to device images.
Pattern pictures retain child-first command lists and device-resolution cells.
Use `svg.recordBounded(a, source, width, height, faces, depth, pixels, work)`
to limit occurrence depth, cached pattern pixels and repeated copies.
The display list exposes a subset of the original Silk filter and nested picture commands.

[Image sampling](image_sampling.silk) offers an optional cache of expanded
premultiplied pixmaps with an aggregate pixel budget. Keep source IDs
stable and unique within the cache. The software renderer continues to
sample the virtual expansion without allocating a larger bitmap.
[Line validation](checked_lines.silk) checks f32 input for the vector
rasterizer separately from the native f64 SVG scanline path.

Use `svg.record(a, source, width, height, faces)` to create an owned [display list](display.silk). It stores device-space edges, resolved paints and layer operations. Source bytes and face data can be released after recording. Keep the allocator alive until the list is dropped. Call `list.execute(pixels)` to clear and replay a full buffer, `executeRange(start, end, pixels)` to composite a balanced command range or `hitTest(x, y)` for the topmost recorded element. Recording accepts up to 2²⁶ viewport pixels and 2²⁶ retained image pixels.
Use [executor.validate](executor.silk) before lowering a retained command stream. The preflight checks child-first references, layer and mask balance, filter-image ordering, depth and live surfaces without allocating buffers. To embed a device-space child picture of the same size, call `list.embed(cmd, .Some(&picture))`. It snapshots the child once and rejects the 64th level before allocating pixels. Passing `.None` creates a transparent slot.


The standalone [GPU adapter](gpu/) lowers this list to a WebGPU scene. The [graphics host](../gfx/svg/) adds cached textures, retained documents, in-memory image resources, animation sampling and affine mesh extrusion.

## Text and fonts

Use `svg.renderWithFonts(a, source, width, height, pixels, faces)` for documents with text. The final parameter is a slice of parsed [fonts](../fonts/) faces. The renderer reads no system fonts and makes no network requests. Keep each font’s source bytes alive during the call. The other render functions start with an empty face list. They can still use fonts embedded in the SVG. Text with no available font is skipped.

```silk
import svg
import fonts
import std.mem.allocator { AllocRef }

fn label(a: AllocRef, bytes: str, pixels: &mut [u32]) -> bool {
  var font = match fonts.parse(bytes, 0) {
    .Some(f) => f, .None => { return false },
  }
  var faces: [1]fonts.Font = { font }
  var source: str = "<svg><text x='64' y='32' font-size='24' text-anchor='middle'>AVA</text></svg>"
  return svg.renderWithFonts(a, source, 128, 48, pixels, faces[..])
}
```

[Text layout](text.silk) is also usable independently through `import svg.text`. Use `Span.regular(size)` and `characters(a, utf8, spanIndex)` to initialize optional fields. Default fallback follows input order. Use `prefer(index)` to give a span its own ordered list. Set OpenType features and variations with `feature(tag, value)` and `axis(tag, value)`. These lists accept up to 16 entries each and shaping runs allow 64 feature ranges. Character positions and cluster owners use scalar indices. Coordinates are user units and rotations are clockwise degrees.

- `simpleLayout(a, faces, spans, characters)` shapes text with the Silk font engine. It resolves fallback, cluster ownership, paragraph direction, visual run order, vertical orientation, positioning lists, baseline alignment and chunk anchoring. Each absolute position begins a new shaping chunk. Compatible spans can share a run, preserving kerning across style changes.
- `layout(a, faces, spans, characters, lengths, paths)` additionally accepts textLength ranges and measured [text paths](text_path.silk). `OnPath.make` measures transformed flattened geometry. Offset fractions scale with the measured length. Lookup uses binary search. Clusters outside an open path are hidden.
- Call `wrap` or `wrapInAreas` on a mutable character slice before layout. Silk’s UAX #14 line breaker supplies opportunities. The [area code](text_area.silk) intersects full-height line bands with flattened regions and subtracts exclusion shapes. It supports rounded margins and separate alignment of the last line.
- `glyphGeometry`, `spanGeometry` and `decorationGeometry` append to a caller-owned segment vector. The renderer sends these outlines through the ordinary fill, stroke, gradient, mask and filter pipeline.

[The XML adapter](text_xml.silk) handles nested tspan, links, local textPath and tref references, position lists, textLength, presentation attributes and CSS. It inherits font declarations from outer groups, supports white-space and xml:space, and decodes numeric references and the five predefined XML entities in text content. It limits each text element to 262,144 characters and 16,384 spans. Wrapped text uses per-line metrics for nested spans. Shape-inside and shape-subtract accept local shape URLs and CSS polygons.

- [Document fonts](text_fonts.silk) resolve top-level `@font-face` rules from embedded stylesheets. `local()` checks full or PostScript names against the supplied faces. Data URLs accept OpenType, TrueType, WOFF and WOFF2 through [webfonts](../webfonts/). A document family takes precedence over an installed one. Font choice includes CSS weight ranges. The renderer permits 128 resolved rules per document and caps encoded data URLs at 32 MiB each.
- The [legacy font adapter](text_legacy.silk) reads SVG 1.1 font elements, path glyphs, horizontal advances, hkern Unicode pairs, Arabic forms, missing glyphs, ligatures, altGlyph and altGlyphDef. It uses a 1000-unit default line box when there is no binary face.
- Glyph placement includes synthetic oblique and [synthetic bold](text_bold.silk), variable font axes, automatic optical sizing, font-size-adjust and selected font-variant settings. Object-bounding-box gradients on text use glyph cells. Decoration lines use the declaring span's metrics across its descendants.
- The renderer paints [COLR v0 and v1](../fonts/color.silk) glyphs and [OpenType SVG glyph documents](../fonts/svg_glyphs.silk), including shared documents, gzip compression, ancestor transforms and solid context-fill/context-stroke. SVG glyph documents are limited to 16 MiB and cannot recursively load font resources.

Remaining differences include full CSS property inheritance and shorthand resets, bidi isolates, nested textLength interactions, some whitespace processing and self-intersecting shape exclusions. Generic families depend on caller-supplied ordering. CSS unicode-range, external font URLs, arbitrary glyph child trees, vertical SVG fonts, legacy glyph arc transforms and all combinations of decoration paint order with nested spans are incomplete. Text painting uses the default COLR palette. [Bitmap glyphs](text_bitmap.silk) support PNG strikes in sbix and CBDT. Axis-aligned uniform scaling uses box filtering at full opacity. Rotated, stretched or translucent glyphs use inverse-mapped bilinear sampling. Context gradients, color-glyph opacity and clipping can differ. The layout path uses 64 chords per Bézier segment, with adaptive flattening for paths containing arcs. No performance parity claim is made for text.

[Layout checks](text_tests.silk) port upstream HarfBuzz expectations for AVA kerning, composition, combining marks, fallback, cross-span shaping, positioning, anchor chunks, line breaking, vertical glyph substitution, shape exclusion, margins and alignment. [Pixel tests](text_references.silk) compare all 90 upstream text input/reference pairs at their native viewports. They require every premultiplied pixel to match, including antialiasing. Except for the invalid textPath reference, the reference must also paint at least one pixel. Both sides are rendered by Silk. Additional checks sample COLR v0 and v1, sbix and CBDT pixels and render a self-contained SVG font without supplied faces.

The [font fixtures](../fonts/fixtures/) include Noto Sans, Noto Serif, Noto Mono, M PLUS 1p, Amiri and Roboto Flex subsets from the pinned SVG suite. See the [Noto](../fonts/fixtures/Noto-LICENSE-OFL.txt), [M PLUS](../fonts/fixtures/MPLUS1p-LICENSE-OFL.txt), [Amiri](../fonts/fixtures/Amiri-LICENSE-OFL.txt) and [Roboto Flex](../fonts/fixtures/RobotoFlex-LICENSE-OFL.txt) licenses. `SvgGlyphs.ttf` was generated by the source suite’s `svg-glyph-font` task.

## Coverage

| Area | Supported |
| --- | --- |
| Geometry | All absolute and relative SVG path commands, implicit repetitions, compact arc flags, smooth controls, rounded rectangles, circles, ellipses, lines, polylines and polygons |
| Coordinates | Root and nested viewBox and preserveAspectRatio, matrix, translate, scale, rotate, skewX and skewY, percentages and common absolute length units |
| Structure | Groups, links, switch with requiredExtensions, use shadow selector scopes and context paints, local symbol instances, defs, display, visibility, viewport overflow and isolated opacity |
| Style | Presentation attributes, inline declarations, embedded stylesheets, SVG namespace prefixes, solid paint variables, affine CSS transforms, inherited currentColor, solid CSS colors, fill and stroke opacity |
| Paint | Nonzero and even-odd fill, butt, square and round caps, miter, bevel and round joins, dash arrays and offsets, pathLength calibration, [vector effects](vector_effects.silk), crispEdges, optimizeSpeed, repeating pattern fills and strokes, [hatches](hatch.silk), [markers and paint order](markers.silk) |
| Images | Embedded PNG, JPEG and SVG data URLs, [ICC profiles](profiles.silk), PNG gamma and primaries, orientation, aspect ratio, nearest, bilinear and pixelated sampling |
| Gradients | Linear and two-circle radial, cross-kind href templates, object or user coordinates, CSS and attribute gradient transforms, pad, repeat, reflect and [bilinear or bicubic Coons meshes](mesh.silk) |
| Layers | Local clip paths and masks, object and user coordinates, alpha and luminance masks, add, intersect, exclude and subtract, isolation, [linear RGB source-over](linear.silk) and all 16 CSS blend modes |
| Filters | Local URL chains, templates, named results, source and background images and alpha, gradient and solid paint inputs, primitive subregions, sRGB and linearRGB |
| Primitives | Flood, offset, merge, blend, composite including arithmetic, color matrix, component transfer, blur, drop shadow, morphology, convolution, displacement, tile, lighting, turbulence and feImage |
| CSS filter functions | blur, brightness, contrast, drop-shadow, grayscale, hue-rotate, invert, opacity, saturate and sepia |

The renderer flattens curves at 1/8 device pixel tolerance. The [stroke pass](dash.silk) measures dashes in local or non-scaling host coordinates. Percentages retain their viewport basis when pathLength calibrates other distances. A zero pathLength uses [bounded rational arithmetic](path_length_limit.silk) to preserve percentage offsets through interval selection. It rejects unrepresentable polynomial coefficients. Crisp edges use a single center sample. Scan conversion intersects four horizontal cuts per pixel and integrates horizontal span lengths. It evaluates winding before coverage and applies source-over compositing once for each fill and stroke.

### Scope and limits

Use this for controlled static artwork. The default reader accepts a subset of XML with quoted attributes. It rejects DTDs, skips comments and processing instructions, and does no DTD entity expansion or namespace resolution. The caller sets the output viewport. Without a viewBox, one user unit maps to one pixel. Unknown SVG containers expose their children. Use the XML adapter to filter foreign namespaces.

[Planar CSS transforms](projection.silk) handle matrix3d, positive-W clipping, viewport boundaries and translateZ under perspective. Arbitrary 3D transform lists, preserve-3d, projected stroke widths for ordinary scaling strokes, projective gradients and raster images remain incomplete. Filter resolution resampling and full use shadow styling are also incomplete. [Basic clip shapes](clip_shape.silk) include inset with uniform rounded corners, circle, ellipse, polygon, path and geometry boxes. The scan converter combines simple clip geometry by union and nested clips by intersection before antialiasing. Text, use elements and individually clipped children still use separate coverage surfaces. [CSS image masks](mask_image.silk) support embedded SVG and raster URLs, [linear and radial gradients](mask_gradient.silk), repeating gradients, positioning, size, repeat, origin, clip and layer composition. Complex color hints, mixed-unit expressions and some transformed image edges can differ. For effects, rectangles use geometric bounds and other elements generally use the rendered pixel extent. Transformed regions use axis-aligned device bounds. Filter primitives read presentation attributes with limited inline style support. It implements a subset of the original CSS, length and gradient rules. Object bounds and dash positions use flattened geometry. Extreme coordinates, tangential radial gradients and closed dashed seams can differ from the original Silk.

[Images](images.silk) use the [codec](../codec) decoders. Embedded SVG documents have their own stylesheets and ID resolution. The loader accepts base64 and percent-encoded data, with limited support for CSS image orientation expressions. External resources require explicit registration. Patterns rasterize a single cell, repeat under shape coverage and support local templates, object and user coordinates, viewBox and projective CSS transforms. Visible pattern overflow uses a bounded range of neighboring copies, including stroke and marker bounds. Extents for overflowing filters, embedded documents, text and distant strokes can differ. Full template inheritance remains incomplete. Non-scaling strokes inside a pattern use its local host coordinates. Rotated image edges and pattern resampling can differ from the original Silk.

Marker placement supports start, mid and end roles across subpaths, auto-start-reverse, context paints, stroke-width or user units, viewport clipping and non-scaling strokes. Arc tangents, coincident vertices, nested marker cycles and marker styles can differ. Mesh gradients share patch boundaries and use monotone, chord-scaled Hermite interpolation for bicubic color. Rendering caps each patch axis at 64 subdivisions, with 16,384 patches and 4,194,304 grid cells per mesh. Oversized or highly folded surfaces can fail. Hatch strokes support repeated paths and templates. Complex dash patterns, fractional strip clipping and overlapping translucent strips can differ.

[Lighting and turbulence](../graphics/effects.silk) support distant, point and spot lights, diffuse and specular response, fractal noise and stitching. Convolution and lighting resample to kernelUnitLength grids when specified. feImage supports embedded data and local element references. Embedded image and pattern expansion is bounded to eight levels, pattern cells to 2²⁴ pixels and turbulence to 32 octaves.

Limits include 64 nested elements including use expansion, 262,144 elements or visits, 128 matched declarations per subject, 64 gradient stops, 16 gradient templates, 64 dash lengths and 1,048,576 segments, vertices or edges per path. A filter chain or mask list can contain 16 entries. Each URL filter allows 64 primitives, 16 templates, 256 convolution coefficients or transfer samples, and up to 2²⁶ retained result pixels. Layer isolation and effects allocate full viewport surfaces. Named filter results remain live until the URL filter finishes. Restrict dimensions and input complexity when embedding.

## Verification and benchmarks

```sh
silk task check svg both
silk task optimized svg both
silk task bench svg both
silk task render svg both
```

[tests.silk](tests.silk) checks parsing and rendering behavior plus 441 base reference cases at their declared dimensions, including the 90 text pairs above. The entire the original Silk `own` suite contributes 14 SVG pairs and a literal 4×4 RGBA oracle. Eleven additional pairs cover gradients from the `painting` suite. Another 325 cases include all 157 filter pairs, 81 images, nine patterns, 23 clipping, 32 masking, 18 compositing and five structure cases. These are reference comparisons, and passing one does not establish support for all behaviors of a feature. Comparisons require exact output across every pixel. Each input is also recorded and replayed against immediate rendering. The `.pairs` files in [fixtures](fixtures/) group the upstream SVG inputs and references by suite, retaining filenames and normalizing trailing whitespace. Run from the repository root so the test can read the fixtures.

[Extended checks](animation_tests.silk) compare 63 upstream animation snapshots, 63 additional static references, four compressed document and external use cases, and one nested external asset case in both immediate and retained rendering. Another [70 pairs](render_harness/fixtures.pairs) cover the render harness additions, including color profiles, CSS, use shadow inheritance, markers, mesh gradients, hatches, applied vector effects, planar projection and pattern overflow. Together the suites cover 642 immediate and retained reference cases. The extension covers the remaining clipping, clip-shape, masking and compositing references, CSS path data, compressed SVG, calibrated dashes and non-scaling strokes. Each `.frames` record contains the sampling time in seconds, a fixture identifier, source XML and reference XML. A time of -1 selects ordinary static rendering.

[bench.silk](bench.silk) ports the original Silk iconset generator with seed 7. It prepares 128 distinct 32×32 documents, warms up once, then times eight batches of XML parsing, style resolution, path construction and rasterization. Source generation, checksum verification and PNG encoding are outside the timed interval. Compare the printed nanoseconds per icon and checksum across backends.

[Geometry workloads](bench_geometry.silk) also generate instances, large maps, mixed curves, paint servers, stylesheets, compositing, clipping, masking and filters. Tests compare six historical SHA-256 digests and byte counts. [Tiger normalization](bench_tiger.silk) verifies benchmark asset pins and canonicalizes its viewport and XML without bundling or downloading the asset.

[Workload preparation](bench_workloads.silk) accepts a JSON manifest, cache directory, explicit fetch flag, workload selection and [runner](bench_runner.silk). For local measurements, use `Native` with `invoke` for bounded output, a deadline, protocol validation and process wall time. [Protocol helpers](bench_protocol.silk) also parse measurement flags, compute medians, find Callgrind Ir counts and compare compatible JSON reports.

[Image workloads](bench_images.silk) generate 22 SVG files across nested viewports, sampling, orientation, grayscale PNG and baseline JPEG. Native JPEG generation requires `cjpeg`. Tests supply a deterministic valid JPEG through the runner interface.

After `silk task svg install-lexbor`, run `silk task svg corpus both` to check the corpus tools using local fixtures. [Corpus validation](corpus.silk) compares straight-alpha RGBA, including RGB under transparent pixels. Lexbor 2.5 supplies HTML tree construction and strict XML byte decoding. The archive checks link libarchive 13 on Linux or the system libarchive on macOS.

[Reference runs](corpus_runner.silk) check complete own-fixture manifests, renderer exits, malformed rejection contracts and the combination of alternative equalities with every inequality. Pass `validateOnly` to skip renderer calls and count no pixel passes. [Specification downloads](corpus_download.silk) require explicit whole-catalog updates to change pins. [Suite caches](corpus_suites.silk) stage content in a fresh directory, verify download hashes, compare the pinned inventory with the receipt and rehash extracted resources before reuse. Tests use a local provider and temporary fixtures only.

### Original Silk oracle and timing

[differential.py](render_harness/differential.py) renders the same files with the original Silk harness and with `build/svg-render-test-harness-direct`, then classes each case as same, near, aa, diff, size or status. Build the original harness once in a modules checkout with `$ORIGINAL_SILK build --manifest-path lib/svg/svg-render-test-harness/silk.toml --release`. The script finds the checkout at `../modules`, or at `../../modules` from a worktree. Pass `--checkout` and `--silk` to use another one. Without `--corpus` it checks the local manifests from the checkout.

The external corpora are pinned in the modules file `lib/svg/modules/tests/suites.lock.json`. resvg is pinned at revision `91455ee06d08ac2bfeab2b035ed2cfbfd0a68614`. Fetch only that commit with `git init resvg && git -C resvg fetch --depth 1 https://github.com/linebender/resvg 91455ee06d08ac2bfeab2b035ed2cfbfd0a68614 && git -C resvg checkout FETCH_HEAD`. The W3C SVG 1.1 suite is the `20110816` archive `W3C_SVG_11_TestSuite.tar.gz`, with SHA-256 `b5f46cca1ad79b670f9179770b2366c57efd5c671d084144090feab4b7ff1030`. Pass `--corpus resvg/crates/resvg/tests/tests --depth 2` or `--corpus w3c/svg`.

| Corpus | same | near | aa | diff | size or status |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local manifests | 1,074 | 4 | 210 | 22 | 0 |
| resvg | 26 | 0 | 1,626 | 99 | 0 |
| W3C SVG 1.1 | 1 | 0 | 458 | 66 | 0 |

The resvg diff cases are 5 in filters, 0 in masking, 25 in paint servers, 46 in painting, 11 in shapes, 8 in structure and 4 in text. [compare.py](render_harness/compare.py) passes all 663 reviewed manifest images.

[bench_compare.py](render_harness/bench_compare.py) times one document per workload inside the process for the original Silk `svg-bench` and both Silk backends, and reports whether the pixels match. Build `svg-bench` in the checkout with `$ORIGINAL_SILK build --manifest-path lib/svg/modules/bench/silk.toml --release`, then build `build/svg-bench-direct` and `build/svg-bench-llvm` from [bench.silk](render_harness/bench.silk). These are the medians in milliseconds per document from `--samples 3 --iterations 3` on a 4-core Linux machine:

| Workload | Original Silk | Silk direct | Silk LLVM | LLVM / the original Silk |
| --- | ---: | ---: | ---: | ---: |
| iconset | 0.073 | 0.103 | 0.075 | 1.03 |
| tiger | 13.1 | 26.7 | 21.0 | 1.60 |
| largemap | 20.2 | 36.9 | 28.0 | 1.39 |
| mixedcurves | 10.6 | 17.0 | 12.0 | 1.13 |
| stylesheets | 26.0 | 38.9 | 28.3 | 1.09 |
| instances | 16.3 | 24.6 | 17.4 | 1.06 |
| paintservers | 9.6 | 26.6 | 21.0 | 2.20 |
| compositing | 11.5 | 22.1 | 12.1 | 1.06 |
| clipping | 9.6 | 17.5 | 12.9 | 1.34 |
| masking | 11.0 | 24.7 | 19.4 | 1.76 |
| filters | 13.8 | 18.7 | 14.2 | 1.03 |

## Sources

Adapted from [silk-lang/modules at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib), especially `svg/modules/src/{used_geometry,used_paints,vector_path}.silk`, `graphics/modules/geometry/src/{numeric,svg,shapes,arcs}.silk`, `graphics/modules/vector/src/paint.silk` and `svg/src/bench_geometry.silk`. The XML reader and scanline backend are Silk implementations. The layer and filter ports also draw on `svg/modules/filters/src` and `graphics/modules/vector/src/{filter,layer}.silk`. Text layout and geometry draw on `svg/modules/text/src/{layout,lines,areas,on_path,paths}.silk` and `svg/modules/src/used_text.silk`. Fixtures come from `svg/modules/tests/fixtures`. The [MIT](LICENSE-MIT) and [Apache](LICENSE-APACHE) files are copied from the original SVG library.

See [SVG tasks](TASKS.md) for native, XML, WebGPU, WebAssembly and bootstrap commands.

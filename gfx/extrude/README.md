# gfx_extrude

Import this package by path to turn vector outlines into indexed PBR meshes without a GPU. It uses the parent package's font shaper, SVG flattener and graphics primitives. The [engine](../engine) reexports the public functions.

- `extrudeTextToPbrMesh(allocator, fontData, text, weight, config)` reads face zero of the supplied OpenType data, shapes the run with the requested weight, extracts glyph paths at one world unit per em, and centers the result. The weight axis is clamped to 100 through 1000.
- `layoutShapedTextOutlines(allocator, faces, &options)` runs SilkUI text layout, including fallback, line wrapping and bidirectional text. Its path is in CSS pixels. The result includes line and glyph counts, measurements, the end of each outlined glyph and diagnostics for missing or color glyphs without outlines. It applies the first six OpenType variation settings and reports truncation.
- `extrudeShapedTextToPbrMesh(allocator, faces, &options, config)` keeps those measurements and diagnostics and builds a centered mesh. Set `config.scale` to world units per CSS pixel. Caps are computed independently for each glyph. Overlapping cursive glyphs can share interior faces.
- `extrudePathToPbrMesh(allocator, segments, config)` accepts SVG path segments in Y-down coordinates. It closes each contour and centers the shape. It handles simple nested rings with even-odd filling. Use nonintersecting outlines. A complete SVG document, styling, stroke expansion and compositing are outside this function.

Start with `ExtrudeConfig.defaults()`. Depth, XY scale and curve tolerance must be positive. Set bevel size to zero for flat caps, or supply up to 16 segments per side. The bevel radius is limited by the extrusion depth and adjacent edge lengths. Bevel strips share indexed vertices. Their normals follow the circular profile and meet the straight wall with zero Z component. Triangle counts can differ from Silk because the caps use horizontal trapezoids. The returned mesh has +Y up, front faces at positive Z, local indices and position, normal, UV and tangent attributes.

The [standalone test](../engine/example/main.vel) checks a rectangular path with a hole, a variable-weight font, slot replacement and the rendered counter of an O on both RGBA and BGRA canvases.

The [shaping checks](../engine/example/shaped_tests.vel) use the bundled Roboto Flex and Amiri subsets. They also check color glyph diagnostics when the upstream Twitter Color Emoji subset is present in the adjacent modules checkout.

## Text from a laid-out UI

Pass a ready `silkui.Tree`, its `uiText.TextSystem` and a slice of `UiTextPlacement` to `extractUiTreeTextOutlines` or `extrudeUiTreeToPbrMesh`. Each placement associates a node with its retained paragraph, an optional pixel offset from the node bounds and a writing direction. The caller supplies the paragraphs so the extrusion follows line placement, including columns, justified text and initial letters. Vertical runs use the font treatment's upright setting. Hidden and fully clipped nodes are skipped. The function does not cut partially clipped outlines or apply CSS transforms.

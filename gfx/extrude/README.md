# gfx_extrude

Import this package by path to turn vector outlines into indexed PBR meshes without a GPU. It uses the parent package's font shaper, SVG flattener and graphics primitives. The [engine](../engine) reexports the public functions.

- `extrudeTextToPbrMesh(allocator, fontData, text, weight, config)` reads face zero of the supplied OpenType data, shapes the run with the requested weight, extracts glyph paths at one world unit per em, and centers the result. The weight axis is clamped to 100 through 1000.
- `extrudePathToPbrMesh(allocator, segments, config)` accepts SVG path segments in Y-down coordinates. It closes each contour and centers the shape. It handles simple nested rings with even-odd filling. Use nonintersecting outlines. A complete SVG document, styling, stroke expansion and compositing are outside this function.

Start with `ExtrudeConfig.defaults()`. Depth, XY scale and curve tolerance must be positive. Set bevel size to zero for flat caps, or supply up to 16 segments per side. The bevel radius is limited by the extrusion depth and adjacent edge lengths. Triangle counts can differ from Silk because the caps use horizontal trapezoids. The returned mesh has +Y up, front faces at positive Z, local indices and position, normal, UV and tangent attributes.

The [standalone test](../engine/example/main.vel) checks a rectangular path with a hole, a variable-weight font, slot replacement and the rendered counter of an O on both RGBA and BGRA canvases.

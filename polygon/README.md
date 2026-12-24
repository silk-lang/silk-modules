# polygon

Cuts closed outlines into triangles. Outlines may have holes, cross each other and cross themselves.

```silk
import polygon

var m = try polygon.fill(a, points, contours, .NonZero)      // or .EvenOdd
// m.vertices and m.triangles fill it. m.boundary and m.boundaryContours go around it, holes the other way around.
```

A `Contour` is a run of `points`. `fillEdges` takes loose edges instead. `flattenQuad` and `flattenCubic` turn curves into short lines first. [gfx3d](../gfx3d/) uses it for `extrude`, [lettering](../lettering/) for text and SVG pictures.

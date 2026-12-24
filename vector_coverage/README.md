# Vector coverage

This Silk package shares analytic device-space path coverage between
[font masks](../fonts/raster.silk), the [CPU scene renderer](../graphics/scene_cpu.silk)
and the [vector painter](../graphics/vector). It has only standard library
dependencies. Package consumers can import `Path`, `mask` and `VectorError`
through the dependency alias in their manifest.

Build a `Path` with `Path.make(allocator)`. Straight, quadratic and cubic
segments use double-precision coordinates. The rasterizer integrates
signed area after flattening, clipping and narrowing each line. Fill calls
implicitly close the final contour. `mask(allocator, &mut path, width, pixels)`
writes nonzero winding coverage to the low byte of each covered `u32`.
Clear the output first. Height is inferred from the pixel count.
The return value indicates whether the edge bounds intersect the target.
On any path construction error, discard or clear the partially built path.

`strokeOpen` supports open polylines with butt caps, miter joins and a bevel
fallback at the supplied miter limit. `roundSegment` draws a capped line.
`strokeClosedRound` draws closed contours with round joins. `strokeRound`
also accepts flags for the smooth points introduced by curve flattening.
This is a subset of the upstream stroke API.

The lower-level `accumulatePath` fills a zeroed, reusable `Vec<f32>` with
signed coverage differences. Its `Region` has half-open pixel bounds and a
stride including two guard cells. Start a prefix sum at zero for each row.
Clear the consumed cells, including the guards, before reusing the vector.

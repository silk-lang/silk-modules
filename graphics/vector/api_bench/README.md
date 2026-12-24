# Graphics API benchmark

The six workloads of the original Silk's `lib/graphics/modules/vector/bench`, drawn
through the graphics package with the calls the upstream bench makes:
`VectorPath`, `Stroker`, the sparse strip `Rasterizer` and `fill` with
`Solid`, `Gradient` and `ImagePattern`. Run it with
`python3 graphics/vector/bench/compare.py --api --allow-differ strokes`.
Results are in [RASTER.md](../../RASTER.md).

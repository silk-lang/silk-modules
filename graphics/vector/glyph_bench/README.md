# Glyph outline benchmark

Many small outline fills through `graphics.Rasterizer`, the shape of font
rendering: 2000 circles and stars 20 to 40 px across (`glyphs`), 4000 of
4 to 24 px (`small`), and the glyphs again with a solid fill (`painted`).
The coverage scenes do not paint, so their images stay white. Each scene
prints the median and the fastest of 20 frames in milliseconds.

[silk](silk) is the same program through the original Silk's `graphics-vector` API. Build
both and run them pinned to one CPU:

```sh
silk build --backend=llvm -O3
(cd original && $ORIGINAL_SILK build --optimization speed --ignore-warnings)
taskset -c 3 .silk-cache/out/graphics_vector_glyph_bench
taskset -c 3 original/build/x86_64-unknown-linux-gnu/release/graphics-glyph-bench
```

Results are in [RASTER.md](../../RASTER.md).

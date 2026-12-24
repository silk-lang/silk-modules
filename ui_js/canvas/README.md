# Canvas 2D

This standalone package implements the draw command stream from the [upstream canvas](canvas2d.js) in Silk. It uses the parent repository's vector rasterizer, graphics compositing, font shaping, and embedded font subsets. Run `silk run` here for offline wire checks. In [the Node package](../node/), run `silk run --target tests` for the upstream demo and JS pixel tests.

```sh
cd ../node
silk run --target node -- ../canvas/demo.js --headless ../canvas/headless.script
```

A `Store` owns premultiplied RGBA surfaces keyed by node ID. Call `Store.make(a)`, then `submit(bytes)` with whole batches of length-prefixed little-endian commands. Both consumers share the original eleven operation numbers. The implementation handles size/reset, fill and clear, quadratic and cubic paths, dashed strokes, shaped fill and stroke text, pixel upload, scaled or transformed image and canvas drawing, path clip masks, linear/radial/conic gradients, patterns, shadows and composite modes. Rectangles without effects paint directly. Command parsing rejects malformed sizes. Earlier successful commands survive later errors.

Use `setPixels` to install premultiplied packed 0xRRGGBBAA pixels, `read` for straight RGBA bytes with transparent padding outside the bitmap, and `remove` to release one node. Borrow `surface` or `surfaces` only until the next mutation. The returned pixels are suitable for the window scene. `measure(a, fontKey, text)` takes the JS writer's canonical font key, such as `normal 400 14 monospace`.

Surfaces are limited to 16,777,216 pixels each, gradients to 256 stops, masks and dash sequences to 1024 paths or values, and text to 65,536 UTF-8 bytes per call. Font selection uses the bundled regular, bold and monospace subsets. Metrics use control point bounds. Arbitrary font families, exact system hinting, italic synthesis, worker offload and byte-identical browser antialiasing are outside this renderer. Pixel round trips can lose precision at low alpha. The upstream JS layer also limits filters and letter and word spacing.

`Offload.make(appPool.handle(), group, wake)` owns a thread-safe store.
`submit` queues single-canvas non-text commands. Text and cross-canvas
batches flush their inputs before executing inline. Call `collect` after
the worker wakes the owner. `read` and `flushNode` claim queued work on the
calling thread when a saturated pool has not yet started it. Each surface
moves to the worker and back without copying its pixels.

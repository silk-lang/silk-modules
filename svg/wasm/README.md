# SVG rendering in WebAssembly

[The guest](main.silk) ports the [the original Silk SVG Wasm interface](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/modules/tools/wasm) to Silk. [The ES module](svg.mjs) exposes `SvgRenderer`, `SvgRenderError` and `unpremultiply` in browsers and Node.

## Build and verify

Use Silk with `--cfg wasmHostImports` and Node 24. Run from the repository root. The [build script](../../fonts/wasm/build.sh) is shared with the font guest. Set `SILK` for another compiler. LLVM requires `wasm-ld` on PATH or an explicit `WASM_LD` path. Direct links in process. Use a compiler with the Wasm 64-bit division fix for accurate turbulence pixels at `-O3` with SIMD.

```sh
sh fonts/wasm/build.sh svg direct
silk --root . --backend=direct -O3 -o build/wasm/native svg/wasm/native.silk
node svg/wasm/test.mjs build/wasm/native build/wasm/direct/svg.wasm
sh fonts/wasm/build.sh svg llvm
node svg/wasm/test.mjs build/wasm/native build/wasm/llvm/svg.wasm
```

[The parity test](test.mjs) passes 441 base fixtures and seven font faces through the JS host and a [native Silk executable](native.silk). It also renders 63 animation snapshots, 63 extended static cases, 70 [render harness pairs](../render_harness/fixtures.pairs) and three compressed documents in Wasm and compares them against the native rendering of the upstream reference artwork. It compares the declared dimensions and every premultiplied RGBA channel exactly. It also checks output scaling without a viewBox, viewport fitting, straight-alpha conversion, invalid fonts and markup, oversized output and repeated renders. Direct and LLVM optimized Wasm both matched all 640 images under Node. This measures native/Wasm agreement on the ported corpus. The separate [CPU suite](../tests.silk) compares inputs to reference artwork.

## Browser

Serve `svg.mjs`, `runtime.mjs` and `svg.wasm` from the generated directory together.

```js
import { SvgRenderer, unpremultiply } from './svg.mjs'

const renderer = await SvgRenderer.instantiate(new URL('./svg.wasm', import.meta.url))
const face = new Uint8Array(await (await fetch('./NotoSans-Regular.ttf')).arrayBuffer())
const svg = '<svg width="48" height="24"><text x="4" y="16">SVG</text></svg>'
const { width, height, pixels } = renderer.render(svg, [face], { width: 192 })
context.putImageData(new ImageData(unpremultiply(pixels), width, height), 0, 0)
```

Set `options.time` to a finite number of seconds to sample animations. Omit it for a static document. The renderer accepts a string or byte array, including gzip or zlib compressed SVG and requires at least one valid font. Width and height override output pixels. Setting a single dimension preserves the intrinsic ratio. `viewportWidth` and `viewportHeight` supply the embedding viewport in CSS pixels, defaulting to 300 by 150. The document frame is resolved before applying the output scale. The [Node adapter](render.mjs) writes two little-endian u32 dimensions followed by straight-alpha RGBA8.

## Interface and limits

`svg_render(svgLength, fontsLength, width, height, viewportWidth, viewportHeight)` receives XML in input slot 0 and repeated little-endian u32 byte lengths plus font bytes in slot 1. Output kind 1 contains the width and height as two little-endian u32 values. Kind 0 contains premultiplied sRGB RGBA8 bytes. Status values 0 through 4 mean success, invalid document, invalid font, too large and out of memory. Errors in the inner renderer can be reported as invalid documents. The Silk [host runtime](../../fonts/wasm/runtime.mjs) provides `env.input`, `env.output`, math and allocator callbacks and copies all results before releasing temporary memory.

The original `svg_render` export renders static markup. The additional `svg_render_at` export takes the same arguments followed by the sampling time in seconds as an f64. The guest reads embedded data resources and has no filesystem or network access. The CPU [scope and limits](../README.md#scope-and-limits) apply. Output is capped at 2²⁶ pixels. Root sizing handles absolute and percentage dimensions from attributes and inline styles. Embedded stylesheet sizing, font-relative units, collection face expansion and exact generic family precedence remain incomplete. Tests run under Node. Throughput relative to the original Silk remains unverified.

# Font shaping in WebAssembly

The [guest](main.silk) ports [font-shape-wasm](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/shape/tools/wasm) to freestanding Silk. It exports `hr_shape`, `hr_font_info` and linear memory. The [TypeScript wrapper](src/harfrust.ts) and optional [Effect service](src/effect.ts) adapt the original HarfRust API. Like the original, the directory is the `harfrust-wasm` npm package: it publishes `src/` and `dist/`, and `harfrust-wasm/harfrust.wasm` resolves to `dist/harfrust.wasm`. See [the upstream license](LICENSE).

## Build and test

Run from the repository root with Silk 690 or later and Node 22.18 or later. Earlier releases reject the standard library's `__builtin_trap` when targeting Wasm (V0095). The [build script](build.sh) compiles `wasm32-unknown-unknown`, emits browser ES modules to `build/wasm/direct/` and installs the guest as `fonts/wasm/dist/harfrust.wasm` for the package. `npm run build:wasm` runs the direct build. No npm packages or WASI runtime are needed. Set `SILK` to an alternate compiler. The optional LLVM build also needs `wasm-ld` on PATH or the `WASM_LD` environment variable.

```sh
sh fonts/wasm/build.sh fonts direct
node fonts/wasm/test.mjs build/wasm/direct
sh fonts/wasm/build.sh fonts llvm
node fonts/wasm/test.mjs build/wasm/llvm
```

`sh fonts/wasm/check.sh direct` runs every test below on a build, and `silk task check-wasm` in [fonts/maintenance](../maintenance/) builds and checks both backends. [The local test](test.mjs) uses the repository's font subsets and runs the generated ES module. It checks UTF-8 clusters, Arabic direction, kerning, axis normalization, outlines, vertical text, repeated calls and malformed options. The [upstream smoke suite](test/smoke.ts) compares all four native original Silk shaping oracles, including named glyphs, mark positioning, ligatures and variation-dependent advances. Use the HarfRust checkout's `harfrust/benches/fonts` directory or fetch the four pinned files with digest verification.

```sh
sh fonts/wasm/fixtures.sh
node fonts/wasm/test/smoke.ts build/wasm/direct/harfrust.wasm build/wasm/harfrust
node fonts/wasm/test/smoke.ts build/wasm/llvm/harfrust.wasm build/wasm/harfrust
```

Without arguments, `npm test` runs the smoke suite on `dist/harfrust.wasm`. The check script typechecks the TypeScript and Effect bindings in a staging copy under `build/wasm/package`, so no `node_modules` appears in the source tree. To typecheck in place, run `npm ci --ignore-scripts` and `npm run typecheck` inside this directory.

## Browser API

Serve `harfrust.mjs`, `runtime.mjs` and `harfrust.wasm` together. The same ES module accepts a byte array, compiled module, Response, URL or string.

```js
import { Harfrust } from './harfrust.mjs'

const shaper = await Harfrust.instantiate(new URL('./harfrust.wasm', import.meta.url))
const font = shaper.font(new Uint8Array(await (await fetch('./Amiri.ttf')).arrayBuffer()))
const run = font.shape('بِسْمِ', { outlines: true, glyphNames: true })
console.log(font.info, run.glyphs, run.outlines)
```

`font(bytes, faceIndex = 0)` returns a face borrowing the supplied bytes. Keep them unchanged while using the face. Each shape operation copies the font into guest memory and returns glyphs in visual order. Clusters are UTF-8 byte offsets. Positions and outlines use font units with y pointing up. Optional features use HarfBuzz syntax. Variations accept a tag-to-number record. Direction, script and language are optional. As in the original, the direction is read from its first letter, script text from its first four bytes, with anything other than four letters meaning `Zzzz`, and an unknown direction falls back to the script's. Variations keep any tag, NaN means 0 and infinities clamp to the axis range. The guest uses a bitset to emit each distinct glyph outline once. Text is a single shaping run. Split mixed-script paragraphs before calling.

## Wire format

`hr_font_info(fontLength, faceIndex)` reads slot 0 and emits kind 2, a little-endian i32 array containing units per em, ascender, descender, line gap, glyph count and axis count. Each axis adds a tag and 16.16 minimum, default and maximum.

`hr_shape(fontLength, faceIndex, textLength, featuresLength, variationsLength, directionLength, scriptLength, languageLength, flags)` reads slots 0 through 6 for font, UTF-8 text, comma-separated features, little-endian u32 tag and f32 value pairs, direction, script and language. Output kind 0 contains i32 direction and script followed by six i32 per glyph for ID, cluster, x/y advances and x/y offsets. Flag 1 requests kind 1 f32 outline streams. Flag 2 requests kind 3 newline-separated names. Kind 4 contains normalized F2Dot14 values as signed i32. Return codes 0 through 5 mean success, invalid font, invalid text, invalid option, shaping failure and allocation failure.

The shared [runtime](src/runtime.mjs) supplies the Silk `env` imports for allocation, math, input and output. It grows memory in pages and recycles freed blocks within a synchronous request. Only the copied outputs survive a call. The upstream Silk binary uses different import names, so use the paired wrapper. The guest accepts any number of features and variation settings and any language length, 16 MiB of text and 512 MiB per input slot, subject to available memory. Variation bytes past the last full eight-byte pair are ignored. `runtime.mjs` at the top of this directory re-exports the runtime for the SVG guest. Direct and LLVM guests passed the Node suites. Browser-engine performance and speed relative to the original Silk remain unmeasured.

# Fonts

Pure Vel ports of the horizontal text path in [Silk Fonts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules). The shaper takes UTF-8 and font bytes and writes glyph IDs, byte clusters, advances and offsets. Optional modules select faces, decode TrueType outlines and append shaped runs to SVG paths.

Run from the checkout root. The tests, benchmarks and renderer use the included Noto subsets and need no system fonts.

```sh
vel task check fonts both
vel task optimized fonts both
vel task bench fonts both
vel task render fonts
```

[The rendering example](render.vel) produces `build/type.png` with the SVG rasterizer and the graphics PNG encoder. It covers Noto Serif ligatures, Noto Sans accented text and Greek.

## Shape text

```vel
import fonts
import std.fs
import std.mem.allocator { AllocRef }
import std.mem.system { makeSystemAllocator }

fn main() -> i32 {
  sys := makeSystemAllocator();
  a := AllocRef.from(&mut sys);
  bytes := match fs.readFile(a, "fonts/fixtures/NotoSerif-Regular.subset.ttf") {
    .Ok(b) => b, .Err(_) => { return 1; },
  };
  face := match fonts.parse(bytes.asStr(), 0) {
    .Some(f) => f, .None => { return 2; },
  };
  glyphs: [32]fonts.Glyph = {};
  shaped := match fonts.shape(&face, "office AVATAR", glyphs[..]) {
    .Ok(r) => r, .Err(_) => { return 3; },
  };
  if (shaped.len != 11 || shaped.advance != 6645) return 4;
  if (glyphs[1].id != 112 || glyphs[1].cluster != 1) return 5;
  return 0;
}
```

`parse` borrows the original bytes. Keep them alive and unchanged while the face is in use. Pass a zero-based face index for a TrueType collection. A standalone font uses index zero. The parser accepts raw TrueType and OpenType sfnt files with Unicode cmap format 4, 12 or 13 and horizontal metrics. Unsupported or absent required tables return `.None`. Optional layout tables use checked, table-relative reads.

Use one output slot per input byte for a conservative buffer size. Only `glyphs[..shaped.len]` is valid after success. Discard partial output on error. A cluster is a byte offset into the original input, so ligatures and combining marks can share a cluster. Missing characters map to glyph zero. Each position is in font units, with positive Y upwards. Multiply the advance by pixel size and divide by `face.unitsPerEm` to measure a line in pixels.

For repeated calls, start with `opts := fonts.defaults()`, customize `opts.kerning`, `opts.ligatures`, `opts.marks` and optionally a four-byte `opts.extraFeature` such as `"smcp"`. Set `opts.script` and `opts.language` to OpenType tags where needed. Defaults use `latn` and the default language. Resolve `fonts.makePlan(&face, &opts)` once per face and options combination, then reuse the result with `fonts.shapeWithPlan(&face, &plan, text, glyphs[..])`. For one-off calls with options, use `fonts.shapeWith`.

## Coverage and limits

| Module | What works |
| --- | --- |
| `fonts` | UTF-8 validation, NFC composition of covered combining sequences, glyph mapping, hmtx metrics, GDEF classes and lookup filters, script and language selection, legacy horizontal kern format 0 |
| GSUB | Single and ligature substitutions, format 3 contextual and chained rules with nested single substitutions, extension wrappers |
| GPOS | Single adjustments, exact and class pairs, mark-to-base, mark-to-ligature and mark-to-mark attachment, extension wrappers |
| `fonts.faces` | `describe` reads static style metadata and registered variable axis ranges. `matchFamily` compares Unicode and Windows family name records, folds ASCII case, and ranks by CSS Fonts 4 width, style and weight. `select` also accepts explicit face descriptors |
| `fonts.collection` | `chain` resolves named families in priority order. `nextRun` selects maximal byte spans by coverage, falling back through remaining faces in input order. Combining marks with nonzero combining class, joiners, variation selectors and emoji modifiers stay with the preceding face |
| `fonts.outline` | `load` decodes unhinted simple and composite glyf points, including transformed and point-attached components. `draw` streams quadratic contours to a PathSink. Recorder stores the original flat f32 opcodes and coordinates |
| `fonts.vector` | `appendRun` adds SVG segments with scaling, pen advances, placement and Y inversion around the baseline |

The shaper supports horizontal left-to-right runs. Complex-script shaping, bidi resolution, AAT state machines, complete Unicode segmentation, device adjustments and arbitrary contextual rules remain outside this port. Unimplemented lookup types are skipped. There are limits of 128 selected lookups per table and 8,192 feature lookup references. Normalized input uses caller storage. Composing a non-NFC sequence can allocate a temporary buffer. Invalid UTF-8, insufficient output, excessive plan size and normalization allocation failures are reported through `ShapeError`.

Face matching reports axis values and suggested synthetic styles. Rendering uses the default font instance. CFF/CFF2 outline drawing, variation deltas, hinting, color glyphs, WOFF decoding and platform font discovery are unavailable. Outline loading allows 64 levels, 4,096 glyph visits and 65,536 points per glyph. Path output may contain a prefix on sink failure. Use trusted fonts.

## Verification

[Tests](tests.vel) compare clusters and positions with HarfBuzz 15.0.0 reference values. The checks include an aggregate fingerprint over all 9,025 printable ASCII pairs in each font and fontTools point fingerprints across all 931 glyphs. Additional cases cover invalid input, fallback, CSS font selection, composite transforms, path commands and pixel placement.

[Benchmarks](bench.vel) run 4,096 shaping calls per workload with cached plans and reusable caller buffers. Timings exclude loading, planning, the warmup and the glyph checksums. The Noto Serif workload exercises ligatures and pair positioning. The Noto Sans workload adds stacked marks and a contextual dotless j. Both verify glyph IDs, clusters, advances and offsets against [weighted reference checksums](verify.vel).

## Sources and licenses

The Vel modules adapt Silk's `parse`, `shape`, `outline`, `faces` and `collection` sources. See [Fontations MIT](LICENSE-MIT), [Apache 2.0](LICENSE-APACHE) and [HarfBuzz / harfrust MIT](LICENSE-shape) notices. The Noto Sans and Noto Serif subsets are unchanged copies from [Silk's test-support fonts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/test-support/fonts), distributed under the [SIL Open Font License](fixtures/Noto-LICENSE-OFL.txt).

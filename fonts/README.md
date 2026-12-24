# Fonts

Native Silk text shaping based on [the original Silk Fonts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/shape). The library takes borrowed font bytes and a UTF-8 run and returns glyphs, clusters, advances, offsets and flags. It uses Silk’s Unicode modules. No system fonts, external shaper or FFI are required.

The [WebAssembly package](wasm/) exposes shaping, glyph names, variable axes and outlines in browsers and Node.

Follow the [toolchain setup](../README.md#quick-start) first. Run these commands from the repository root with the included font subsets.

```sh
silk task check fonts both
silk task optimized fonts both
silk task bench fonts both
silk task render fonts
silk --root "$PWD" -o build/shape fonts/shape.silk
build/shape fonts/fixtures/NotoSerif-Regular.subset.ttf 'office AVATAR'
build/shape fonts/fixtures/NotoSerif-Regular.subset.ttf 'office' --features=-liga --trace
build/shape fonts/fixtures/RobotoFlex.subset.ttf 'AV' --variations=wght=700 --show-extents
```

[The renderer](render.silk) produces `build/type.png`. The [shape command](shape.silk) accepts a string or `--text-file=PATH`. It defaults to character clusters like the original Silk harness. Pass `--utf8-clusters` for byte offsets.

The [shaping tools](tools/) inspect space and word boundaries, check line growth and concatenation and compare benchmark output with the original Silk. Run `(cd fonts/tools && silk task check)` for the bundled cases.

## Inspect a font file

Use [`fonts.directory.FileRef.read`](directory.silk) to inspect borrowed sfnt or TTC bytes, including incomplete directories. A collection’s `count` and `get(index)` follow the extended v1.1 and v2.1 lists when present. Its `legacyCount`, `legacyOffset(index)` and `dsig(field)` expose the public header. The renderer and system discovery use the same list selection.

Each `FontRef` exposes ordered records and tag lookups. `metrics(vertical, extended)` reads paired metric headers and records, distinguishing absent bearings from zero and repeating the final advance for later glyphs. The [cmap](cmap.silk), [name](name_table.silk) and [post](post.silk) readers expose mapping iterators, language tags and glyph names without requiring a renderable face.

For repeated lookups in one face, prepare a `fonts.NominalGlyphs` value once with `prepare(&face)` and call `glyph(&face, cp)`. It returns the same IDs as `fonts.glyphId`. A table built from a sorted format 4 or format 12 subtable answers U+0000 to U+2FFF directly. Other code points, other faces and overlapping or unsorted subtables use `glyphId`. The value holds 24 KiB, so keep it in long-lived storage. `fonts.glyphFor(&face, &plan, cp)` uses the table in a plan.

For clustered scalar lookups, `cmap.CachedLookup.new(subtable)` caches the most recent segment or group without allocating. Its `mapCodepoint(cp)` preserves the distinction between glyph zero and a missing mapping, including in overlapping ranges. Use `cmap.Limits.defaultForFont(&fontRef)` with `Mappings.new` or `Variants.new` to apply the selected MAXP or maxp glyph budget. Reserve `Mappings.unbounded` and `Variants.unbounded` for trusted tables. Raw groups may cover all 2³² code points. [The cmap regression tests](cmap_tests.silk) use the original Silk fixtures.

For repeated queries, map consecutive code points with `cmap.Lookup.new(subtable).mapRange(first, ids)` and read advances with `metrics.advances(first, widths)`. Both write into caller-owned slices. Missing mappings yield glyph zero. The [TrueType reader](glyf.silk) provides `Loca.open` and `PointIter.new` for unexpanded simple glyphs. Use `read` to decode a batch and `next` for one point, even in the middle of a repeated flag run.

Use `fonts.parse.parseModel(data, index)` for table queries on a complete face or a font containing only selected tables. Shaping continues to use `parse` with its existing metric and mapping checks.

- [`SelectedFeatureVariations.new(&font, &coords)`](variation_features.silk) reports the first matching GSUB and GPOS variation indices independently. [`Os2.read(font.os2)`](directory.silk) exposes the table version, width, weight and typographic line preference.
- [`morx.Chain.read(fontTable(&font, 0x6d6f7278), index)`](morx.silk) borrows Apple feature records, state machines and substitutions. [`kerning.Kern.read(font.kern)`](kerning.silk) iterates OpenType and Apple subtables. A standalone kerx payload uses `kerning.Subtable.read(payload, format, 12, tupleCount)`. Its `kerning(left, right)` query distinguishes an explicit zero adjustment from a missing pair.
- [`Charmap.new(&font)`](charmap.silk) combines cmap with DMAP overrides for scalar, batch and variation lookups. The Unicode, variation and raw encoding cursors borrow font bytes.
- [`GlyphNameMap.new(&font)`](glyph_names.silk) exposes stored PostScript or CFF names, iteration and a reverse index. `GlyphNameIndex.get` returns the first glyph with the full stored name. Display names fit in 63 UTF-8 bytes.
- [`GlyphMetrics.new(allocator, font, coords)`](model_metrics.silk) shares global measurements, a point buffer and the selected CFF subfont across glyphs. `view.glyph(id)` returns exact signed 48.16 values and supports `scaledF32(ppem)` and `scaled26Dot6(ppem)`. Model heights and vertical advances use positive magnitudes. An absent outline and an empty outline have distinct representations.
- [`GlyphSources.new(allocator, font, coords)`](glyph_sources.silk) adds source selection to these metrics. Call `view.glyph(id, GlyphSourceOrder.standard(), ppem)` for sbix, CBDT, COLR, VARC and base outline fallback. Use zero for the largest bitmap strike or supply the same positive size as the scaling call. The view caches the largest and most recent strike for each bitmap table. [Custom orders](glyph_source_order.silk) accept up to nine distinct sources, including monochrome EBDT. The standard order skips EBDT. Type 1 has an order entry only.
- [COLR bounds](colr_metrics.silk) honor root and nested clips, transformed layers, gradients and composite modes. [VARC bounds](varc_metrics.silk) apply component conditions, sparse variation deltas and affine transforms to outline control points. Axis storage is limited to 64 normalized coordinates. These queries measure glyphs independently of the rasterizer.

The parser also exposes [embedded bitmap locations and payloads](bitmap_strike.silk), [math constants and kerning](math_table.silk), and [variable composite components and transforms](varc.silk). The components reference packed axis values, conditions and variation indexes in the original font.

The [font parser harness](parse_harness/) verifies directory, core table, layout graph, variation, AAT, CFF/CFF2, model, phase 2 and full format 9 dumps against the original Silk. Run `python3 fonts/parse_harness/check.py` for direct and LLVM checks using the bundled reference hashes.

## Generate fixtures and run the parser benchmarks

The [maintenance package](maintenance/) collects the native and Wasm checks, fixture generators and comparisons. Run these commands in `fonts/maintenance`. Relative arguments use that directory.

```sh
silk task generate-color-fonts --check
silk task generate-layout
silk task generate-aat
silk task generate-cff
silk task font-list --directory ../fixtures --output ../../build/fonts/list.txt --report ../../build/fonts/report.json
silk task check both
silk task check-wasm both
silk task bench-library --iterations 5 --rounds 7
```

Use `generate-color-fonts` without flags to write the COLR, sbix and CBDT examples to `build/fonts/generated`. The original Silk generator uses a different table order and compressed PNG stream from the bundled files. The no-path check verifies its three output checksums. Pass `--check DIR` to compare exact bytes in a directory.

The [parser benchmark](parse_bench/) reads the best cmap over the Unicode range, scans all 65,536 horizontal advances, decodes every TrueType glyph and exercises CFF outlines and subfont selection. It verifies checksums before reporting timings. Pass `--build-reference /path/to/modules/lib/fonts` to compare the five workloads to the original Silk and `--fonts DIR` for additional full fonts. The optional `--harfrust DIR` compares the two CFF workloads on all OTF files under `DIR/tests/fonts`.

## Shape text

```silk
import fonts
import std.fs
import std.mem.allocator { AllocRef }
import std.mem.system { makeSystemAllocator }

fn main() -> i32 {
  var sys = makeSystemAllocator()
  var a = AllocRef.from(&mut sys)
  var bytes = match fs.readFile(a, "fonts/fixtures/NotoSerif-Regular.subset.ttf") {
    .Ok(b) => b, .Err(_) => { return 1 },
  }
  var face = match fonts.parse(bytes.asStr(), 0) {
    .Some(f) => f, .None => { return 2 },
  }
  var glyphs: [32]fonts.Glyph = {}
  var shaped = match fonts.shape(&face, "office AVATAR", glyphs[..]) {
    .Ok(r) => r, .Err(_) => { return 3 },
  }
  if (shaped.len != 11 || shaped.advance != 6645) return 4
  if (glyphs[1].id != 112 || glyphs[1].cluster != 1) return 5
  return 0
}
```

`parse` borrows the original bytes. Keep them alive and unchanged for the lifetime of the face and its plans. Pass index zero for a standalone font or a zero-based face index for a collection.

Only read `glyphs[..shaped.len]` after success. The library defaults to UTF-8 byte clusters. Several glyphs can share one cluster. Missing characters normally map to glyph zero. Positions default to font units with positive Y upwards. Use `shaped.xAdvance` and `shaped.yAdvance` for the total movement. To measure a horizontal line in pixels, multiply its advance by the pixel size and divide by `face.unitsPerEm`.

Decomposition and substitution can produce more glyphs than the input has bytes. Retry with more space on `.BufferFull` and discard partial output on errors. For growable storage, import `fonts.run_buffer { Buffer }`, create `Buffer.new(a)`, call `pushStr`, then `shape(&face)` and read `glyphData()`. A run’s `leansOnBefore` flag records whether an Apple state machine could rely on preceding text. The [buffer](run_buffer.silk) also accepts codepoints, explicit clusters and surrounding context. `clear()` retains capacity and clears segment properties. `reset()` also restores default options.

## Run settings and reuse

- Start with `var opts = fonts.defaults()`. Use `fonts.shapeWith(&face, &opts, text, glyphs[..])` for a single call. Set `opts.direction`, `opts.script` and `opts.language` to override inference or select a language system. Itemize mixed-script text and resolve paragraph bidi order before shaping.
- `fonts.addFeature(&mut opts, "-liga[0:3]")` disables ligatures over a cluster range. `fonts.setVariation(&mut opts, "wght", 700.0)` sets an axis. Both return a success flag. Set `scaled`, `xScale` and `yScale` together for signed output scaling. See [flags](flags.silk) for cluster levels and buffer and glyph masks.
- `fonts.makePlanFor(&face, &opts, text)` infers the script from the run. `fonts.makePlan(&face, &opts)` defaults to Latin when no script is specified. Reuse the resulting plan with `fonts.shapeWithPlan(&face, &plan, text, glyphs[..])`. The plan owns the settings and feature ranges. `fonts.planMatches(&face, &plan, &opts, text)` checks for safe reuse and returns false for custom callbacks.
- [Font functions](funcs.silk) override glyph mapping, advances, vertical origins or extents. A trace callback receives a message and a borrowed buffer view. Returning false on a supported start event suppresses that operation. Keep callback state alive during shaping. A growable buffer can retry and repeat trace events.
- [Serialization](serialize.silk) writes HarfBuzz text to a caller-owned byte buffer. [Separation queries](separable.silk) inspect lookups for context across a cut, including lookups that reach across spaces.

## Coverage and limits

| Area | Coverage |
| --- | --- |
| OpenType | GDEF filters, GSUB and GPOS including contextual, chained, extension, variation and wide lookups, cursive and mark attachment, device adjustments |
| Scripts | Arabic and Syriac joining, Hebrew, Hangul, Indic, Khmer, Myanmar, Thai, Lao and the Universal Shaping Engine |
| Apple Advanced Typography | `morx`, `mort`, `kerx`, `kern` and `trak` |
| Text and metrics | Normalization, variation selectors, fallback marks and substitutions, all four directions and cluster levels, horizontal and vertical metrics, variable advances and TrueType deltas |
| `fonts.faces` | `describe` reads static style metadata and registered variable axis ranges. `matchFamily` compares Unicode, Windows and Macintosh Roman family name records, applies Unicode 18 full case folding, and narrows by CSS Fonts 4 width, then style, then weight, step by step as the original does. `select` also accepts explicit face descriptors. A `Selection` carries the matched `italic` value or `oblique` angle for the font matching variations step, or neither when the face has no such axis. `Narrowing` runs the same matching over candidates offered in repeated passes, without a candidate list |
| `fonts.collection` | `chain` resolves named families in priority order. `nextRun` selects maximal byte spans by coverage, falling back through remaining faces in input order. Unicode marks, joiners, variation selectors and emoji modifiers stay with the preceding face |
| `fonts.outline` | `load` decodes unhinted simple and composite glyf points, including transformed and point-attached components. `draw` streams quadratic and cubic TrueType contours and Type 2 charstrings to a PathSink. Recorder stores the original flat f32 opcodes and coordinates |
| `fonts.vector` | `appendRun` adds SVG segments with scaling, pen advances, placement and Y inversion around the baseline |

### Memory and reuse

`Plan` is an owned value. Pass it by reference when shaping, move it into a cache, or use `plan.clone()` for an independent copy. Keep the original font bytes immutable. Rebuild the plan to change the selected features or lookup order. The indexes depend on those choices.

On x86-64 a glyph occupies 80 bytes and a plan occupies 15,840 bytes inline. Plans with OpenType steps can allocate a further 298,680 bytes for lookup headers, coverage and class maps, second-input digests, script data, contextual rules, ligatures, pairs, a nominal glyph table for U+0000 to U+2FFF and the Arabic fallback forms. An unindexed table falls back to checked reads. Keep the plan cache bounded when serving many faces or scripts. Short, one-off calls skip this allocation below 256 input bytes for `shapeWith` or 256 scalars for `Buffer.shape`.

For repeated runs, the plan can resolve common Latin glyphs, ordered ligatures and horizontal kerning pairs ahead of time. This path requires increasing clusters, default feature selection, no scaling, no custom callbacks and a compatible font. Runs that need the full shaper, including text with combining marks, fall back automatically. Other scripts can reuse nominal glyph and Unicode property tables. Plans never store shaped text.

`Buffer.clear()` retains the initialized input and output storage. Only the current run is visible through `glyphData()`. Newly exposed slots are overwritten or zeroed before use.

Like the original Silk, a plan keeps at most 65,536 lookup steps per layout table and drops the rest. It holds 512 steps, 64 user features, 64 variation axes and 64 bytes of language inline and moves larger sets to the heap, so `Options.moreFeatures` (filled with `appendFeature`) and `Options.moreVariations` take any number of settings. Context is five scalars on each side. Check `Run.successful` before using the output. Exhausting the GSUB or GPOS lookup budget can return a partial run with `successful` set to false. Indexed plans can skip impossible lookups and finish within the budget where an unindexed run would stop early. The malformed-font campaign exercises checked reads and work limits but cannot guarantee safety on arbitrary input.

`fonts.glyf.loadAt` accepts variation coordinates. Use `fonts.outline.drawAt` and `fonts.vector.appendRunAt` with the same normalized coordinates as the shaping plan. The default `draw` and `appendRun` use the default instance. Custom implementations of `PathSink` must supply `curveTo(cx0, cy0, cx1, cy1, x, y)` for cubic segments. Recorder uses opcode 3 for this operation. See [webfonts](../webfonts/) for WOFF 1 and 2.

For repeated glyphs use [`Outlines.new(allocator, &font)`](outline.silk) and `outlines.draw(id, &coords, &mut sink)`. Each view borrows the face and reuses its point buffer and CFF subroutine index. Use [`PathRecorder.new(&mut path, scale, originX, originY)`](vector.silk) for pixel coordinates with the pen on the baseline. The vector and Wasm adapters share the same outline reader. A sink returns `false` on failure.

For raw TrueType points, `outlineToPathFrom(points, .ScanForward, sink)` looks to the second point to choose the start of a quadratic contour with an off-curve first point. `outlineToPath` defaults to `.ScanBackward`. Cubic controls use flag bit 7 and occur in pairs. Consecutive pairs share the midpoint of their adjacent handles.

### Rasterization and caches

- [CFF and CFF2](cff.silk) support Type 2 lines, curves, flex, subroutines, FDSelect and variation blends. A vector run parses the top dictionary once and reuses the local subroutine index and combined font matrix while the active subfont stays the same. Use `cff.Drawer.new(face)` to share that state between glyphs. The drawer first runs each program through a compact evaluator for the common Type 2 operators. On any other operator, or on anything that evaluator does not decide exactly, the full evaluator runs the program again and skips the commands that were already drawn. The subfonts of the first four Font DICTs are read once when the face is parsed, when they do not depend on coordinates. CFF1 endchar composites use Adobe StandardEncoding. Outlines honor top and subfont FontMatrix transforms. For pixel coordinates, use `drawer.drawAtSize(&coords, gid, ppem, sink)` to apply the fixed-point scale to each control point. The [charstring evaluator](charstring.silk) also runs Type 1 programs, including seac, flex and hint replacement othersubrs, multiple master blends and the BuildChar array, through a pluggable `CharstringContext`. An optional `HintSink` receives stems, hint and counter masks in design units. `Subfont.readHinted(&model, id, &coords)` also returns the typed blue zones, stem snaps and hinting parameters of the Private DICT. Grid fitting remains outside this port. Discard partial path commands on failure.
- [CFF model queries](cff_model.silk) expose metadata, charstrings, charset and encoding lookups. Use `Model.open(&face)` for an OpenType face, or `Model.read(container, id, .None)` for a font in a [standalone CFF container](cff_index.silk). For each glyph, use `model.selectFont(gid)`, then `Subfont.read(&model, id, &coords)`. Reuse the result while the subfont and location stay the same. [`measure(&model, &sub, gid, &coords)`](cff_eval.silk) returns the optional width and transformed control bounds in signed 16.16 units. Call `measureAt(&model, &sub, gid, &coords, .Some(ppem))` for the scaled width and control bounds. Check `widthError` and `boundsError` independently. CFF2 uses external advance metrics.
- [Color glyphs](color.silk) draw to a premultiplied RGBA buffer. Pass straight 0xRRGGBBAA foreground and palette overrides. Palette choices support numeric indexes, light and dark. Sources include static and variable COLR v1 paints and clip boxes, COLR v0 layers and PNG strikes from sbix or CBDT. Bitmaps use box filtering and fractional placement. The paint graph is limited to 32 levels, 256 stops per gradient and 33,554,432 pixel visits. Use glyph-sized targets. [Gamma](gamma.silk) provides the DirectWrite grayscale correction separately.
- `fonts.color.drawTransformed` applies an affine placement to scalable COLR paint. [SVG glyphs](svg_glyphs.silk) expose `document(table, glyph)` for borrowed OpenType SVG document bytes and `decompress(a, bytes)` for bounded gzip decoding. The [SVG renderer](../svg/) interprets the selected glyph's element and context paint.
- [GlyphCache](raster.silk) packs cropped A8 masks or premultiplied RGBA bytes into `graphics.atlas.Atlas`. Quantize the pen with `PenPosition.of`, then use `GlyphCache.glyph` with a font ID unique to the face and variation coordinates. A palette handle comes from `cache.palette`. A successful empty result can represent a space. Copy `uploads()` and `uploadBytes()` before `clearUploads()`. Stale atlas handles cause rerasterization. Use `prune` to remove them or `clear` to forget all entries. For worker jobs use `rasterizeStandalone` then `insertPreRasterized` with the same foreground and palette. Buffers are capped at 8192 per side and 4,194,304 pixels. COLR v1 tiles with transformed clips use graph bounds, so translated layers can extend beyond the font header bounds. A root clip box takes precedence. Plain, untransformed outlines use the font header as a conservative bound before cropping. The cache uses the shared `sprites.uploads` queue.
- [LineCache](lines.silk) retains compact positioned glyphs and owned text. Call `beginFrame` once per frame. A line survives while used in the current or previous frame. Use a distinct font ID for every combination of face, features and settings passed to `shape` or `shapeWithPlan`. Reused slots invalidate previous handles. Shape errors are returned to the caller.
- [Native discovery](system.silk) loads TTF, OTF, TTC and OTC files into an owned collection. Use `Collection.new(a, Options.defaults())`, then `directory(path)` for a test directory or `discover()` for Linux, macOS and Windows. Windows scans `%WINDIR%/Fonts` and `%LOCALAPPDATA%/Microsoft/Windows/Fonts` through [wide-character file APIs](system_windows.silk). Use `windowsDirectories(system, user)` to scan explicit roots, including offline installations. Linux prefers `~/.local/share/fonts` over the legacy `~/.fonts` directory. Recursive scans load symlinked font files through their targets and never enter symlinked directories or Windows reparse points, so link cycles cannot recurse. Inspect `report()` for skipped files and truncation.
- [Persistent index](index.silk) caches family names, local names, style ranges and axis flags in SilkFIx1 format. `discover()` uses `~/.cache/silk-modules/font-index-1` on Linux and `~/Library/Caches/silk-modules/font-index-1` on macOS. Set `SILK_FONT_INDEX=0` to skip automatic caching. Windows and custom directories can call `loadIndex(path)` before scanning and `saveIndex(path)` afterward. Path, size and nanosecond modification time determine hits. An index hit loads only the descriptor. Files without a usable face are recorded too, so later scans skip them without opening them. The first call to `data(id)` or `face(id)` opens the read-only mapping once, shared by all readers. A failed lazy mapping yields empty bytes. Keep files unchanged during use. Mapped file sizes, including deferred mappings, count toward `report().mapped`. When initial discovery falls back to copying, `maxBytes` limits heap storage.
- Add an owned application font with `add(bytes)` or a read-only mapping with `addMapped(file)`. If the host already has descriptors it can use `addMappedFaces` or `addLazyFaces`. `appendFrom(&other)` copies descriptors, generic families and fallback registrations, sharing the underlying font storage by reference. Existing IDs stay stable. The original allocator must outlive all copies. `sourceIdentity` and `sourceReady` expose backing identity and readiness without forcing a mapping.
- [DocumentFonts](system.silk) borrows the installed collection and owns a document-local collection. Register web fonts with `local.addFace` and optional CSS family, weight, width and style descriptors. A document family shadows its installed counterpart. `installed(name)` always searches the host, as required by CSS `local()`. Local face IDs follow the installed IDs.
- [Fallback](fallback.silk) uses the collection's CSS family matching and caches character maps and script chains. Configure generic names with `addGeneric` or `defaultGenerics` (included in discovery), then register fallback families with `addScriptFallback` and `addFallback`. Use `chain` with a list of `Family.named(a, name)` and `Family.generic(kind)` entries, `familyFaces` for the faces of one entry, or `matchGeneric` for a generic family. `FontMatcher.fonts()` returns the collection it matches in. `DocumentFonts.alternates` lists SVG font glyphs that `altGlyph` can name. Pass selections to `FontMatcher.new(a, &collection)` through its `select` or `nextRun` methods. Script-specific fallbacks take precedence over general fallbacks, followed by remaining families in insertion order.
- [Generated table readers](tables/) cover 52 OpenType families. Import individual modules such as `fonts.tables.cmap` to read borrowed layouts, record ranges and format unions. Arrays use byte slices, with native integers for offsets and fixed-point wire values. See the [API scope and reproduction commands](tables/README.md).
- The [Wasm wrapper](wasm/) exposes shaping and font information.

## Verify against the original Silk

The [corpus runner](suite.silk) compares serialized glyph output byte for byte with every record in the original Silk’s unmodified `shaping.bin`. It needs the matching HarfRust fixture files. From this checkout, use a separate reference clone.

```sh
git clone https://github.com/silk-lang/modules.git build/silk-modules
git -C build/silk-modules checkout --detach f87d6157f4d38a09894a14c2003acfd984765eb7
git -C build/silk-modules submodule update --init lib/fonts/modules/shape/test-data/harfrust
base=build/silk-modules/lib/fonts/modules/shape
silk task shaping "$base/tests/shaping.bin" "$base/test-data/harfrust/harfrust" both debug
silk task shaping "$base/tests/shaping.bin" "$base/test-data/harfrust/harfrust" both full
```

The pinned [HarfRust revision](https://github.com/harfbuzz/harfrust/tree/1503ff054384cc1d6a701b5ffbdc2f24118a2790) supplies the fonts. No Rust build is needed. All 6,090 portable cases run without a skip list. The original Silk corpus excludes 129 cases requiring Apple system fonts.

`debug` uses `-O0` and `release` uses `-O3`. Both run four long-input regressions, six work-limit checks, eight trace integrations and 120 malformed inputs in addition to the corpus. `full` uses `-O3` and expands the malformed checks to 11,546 probes across 502 fonts. Choose `direct`, `llvm` or `both`.

[Tests](tests.silk) compare clusters and positions with HarfBuzz 15.0.0 reference values. The checks include an aggregate fingerprint over all 9,025 printable ASCII pairs in each font and fontTools point fingerprints across all 931 glyphs. Additional cases cover invalid input, fallback, CSS font selection, composite transforms, path commands and pixel placement.

[Benchmarks](bench.silk) run 4,096 shaping calls per workload with cached plans and reusable caller buffers. Timings exclude loading, planning, the warmup and the glyph checksums. The Noto Serif workload exercises ligatures and pair positioning. The Noto Sans workload adds stacked marks and a contextual dotless j. Both verify glyph IDs, clusters, advances and offsets against [weighted reference checksums](verify.silk).

### Compare line-by-line shaping

The [corpus benchmark](shaping_bench.silk) accepts the same arguments as the original Silk’s shaping harness. Each invocation loads the files, reuses plans and a growable buffer across lines, and prints a 64-bit hash and glyph count. The hash covers glyph IDs, byte clusters, both advances and both offsets. Use the same input and pass count for each implementation. With the reference checkout above, this example prints `9974614153055148840 87428`.

```sh
silk --root "$PWD" --backend=llvm -O3 -o build/shaping-bench fonts/shaping_bench.silk
data="$base/test-data/harfrust/harfrust/benches"
build/shaping-bench --bench "$data/fonts/Roboto-Regular.ttf" "$data/texts/en-words.txt" 1
```

## Sources and licenses

The Silk modules adapt the original Silk's `parse`, `shape`, `outline`, `faces` and `collection` sources. See [Fontations MIT](LICENSE-MIT), [Apache 2.0](LICENSE-APACHE) and [HarfBuzz / harfrust MIT](LICENSE-shape) notices. The Noto Sans, Noto Serif and Roboto Flex subsets are unchanged copies from [the original Silk's test-support fonts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/test-support/fonts), distributed under the SIL Open Font License for [Noto](fixtures/Noto-LICENSE-OFL.txt) and [Roboto Flex](fixtures/RobotoFlex-LICENSE-OFL.txt).


The CFF font subsets come from the original Silk font-parse's [generated fixtures](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/src/generated_cff_fixtures.silk). Noto Serif Display (Copyright 2022 The Noto Project Authors), Noto Sans CJK JP (Copyright 2014–2021 Adobe, reserved name Source) and Cantarell (Copyright 2019 The Cantarell Project Authors) use the [SIL Open Font License 1.1](fixtures/Noto-LICENSE-OFL.txt). The four small color fixtures come from the original Silk font-raster's tests. The raster tests verify palette and layer compositing, bitmap scaling, glyph upload reuse, and frame eviction. CFF tests compare command fingerprints from fontTools RecordingPen.

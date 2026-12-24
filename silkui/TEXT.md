# UI text

[TextSystem](text.silk) ports the layout and drawing path from [ui-text](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/text) using Silk's [font shaper](../fonts/), Unicode library and [layout engine](../layout/). Import `silkui.text` directly. The basic retained tree has no dependency on the dictionary bundle or rasterizer.

## Shape and measure

Run this example with the checkout root as both the import root and working directory.

```silk
import fonts
import silkui.text { TextSystem, TextStyle, Options }
import std.fs
import std.mem.allocator { AllocRef }
import std.mem.system { makeSystemAllocator }

fn main() -> i32 {
  var sys = makeSystemAllocator()
  var a = AllocRef.from(&mut sys)
  var bytes = match fs.readFile(a, "fonts/fixtures/NotoSans-Regular.subset.ttf") {
    .Ok(v) => v, .Err(_) => { return 1 },
  }
  var face = match fonts.parse(bytes.asStr(), 0) {
    .Some(v) => v, .None => { return 2 },
  }
  var faces: [1]fonts.Font = { face }
  var family: [1]str = { "Noto Sans" }
  var system = TextSystem.make(a, faces)
  var key = match system.addStyle(TextStyle.make(family, 16)) {
    .Ok(v) => v, .Err(_) => { return 3 },
  }
  var p = match system.layout(key, "The quick brown fox jumps", Options.make(60)) {
    .Ok(v) => v, .Err(_) => { return 4 },
  }
  return p.lines().len >= 3 && p.measurement.height > 0 ? 0 : 5
}
```

Keep the allocator, parsed faces and backing font bytes alive for the lifetime of the system. Family names are only needed while registering a style. Font and shape keys are local to the system. The first face is the default when no requested family matches. Fallback tries the family chain, then the remaining faces in input order. For variable fonts, the request supplies weight, width and style, optical size defaults to the requested size and explicit variations take precedence. A style accepts six variation overrides and sixteen whole-run feature settings.

Use `system.font(key)` for the rounded ascent, descent, line gap, baseline and other font metrics. Unknown keys yield zero metrics. For a fixed line height, set `style.treatment.lineHeight` before registration. `layoutSpans(text, spans, options)` takes adjacent `Span` records containing UTF-8 start, exclusive end and font key. Cover the entire input once in source order. The output owns its geometry. A single paragraph accepts mixed sizes and styles and expands line height for taller fonts.

* `Options.make(width)` enables wrapping, whitespace collapse and automatic paragraph direction. A negative width gives an unbounded line. Set `whitespace` to `Preserve`, `PreserveBreaks` or `BreakSpaces` for preformatted input. The last option allows wrapping after each retained space. Set `wrap` for emergency, anywhere or unwrapped fitting. Set `breaks` for Unicode line breaking options including CJK tailoring, word breaks and optional soft hyphens.
* `lines()` and `fragments()` describe positions in CSS pixels from the top left. Each line's `first` and `count` index its visual fragments. Each fragment identifies a font key and a shape key. `glyphRun` and `runGlyphs` expose the natural shaped glyphs, relative to the fragment's left edge and baseline. `appendGlyphs` appends final positions including inter-word or inter-character justification.
* `clusters()`, `caret(byteOffset)` and `hitTest(x, y)` retain original byte offsets across transformations and whitespace collapse. Hit testing resolves to cluster edges. A shared logical position at a bidi boundary uses the next cluster's leading edge.
* For `silkui.Tree`, supply `p.measurement` to `setMeasurement` before `frame` and remeasure at the final text width. For `layout.Tree`, `setText(id, p.descriptor)` with `computeWithText(width, height, p.tokens())` supports reflow at the final width. The descriptor uses a uniform line height. Use the paragraph measurement for mixed heights and call `layout` again to obtain final visual positions.
* `shapeOneLine(key, input, out)` appends baseline-relative glyphs for a canvas and returns the horizontal advance. Its input should be a single line. This operation discards transient runs while retaining font plans.

## Draw to a retained tree

[MaskCache](text_mask.silk) converts monochrome glyph outlines into the masks consumed by [paint.render](paint.silk). The [paint test](text_tests.silk) measures a real paragraph, lays out a text node, publishes its masks and checks painted pixels.

1. Make one `MaskCache` per text system. Call `beginFrame` to reset placements while keeping rasterized shapes.
2. Call `append(&system, &paragraph, x, y)` for each text node. The origin is relative to that node's border box. Keep each returned range.
3. Supply a mutable array with at least `cache.count()` entries to `cache.masks`. This publishes borrowed alpha masks. Set each node's `Paint.masks` to its range, set `Paint.foreground` to a straight RGBA color, then render. Finish painting before mutating the cache.

For underlines, overlines and strikeouts, use `Paint.textRun(&parent.paint, masks)`
to copy the element's text settings, including the resolved decoration. Set
`paint.lines = paragraph.lines()` for a paragraph laid out at the node origin.
The [decoration painter](decoration.silk) reads each baseline and width directly,
so a final short line ends at the text edge. Keep the paragraph alive and
unchanged through the draw. A single-line control can omit the line slice
when its measurement already describes the run.

For an atlas renderer, use the fragment's `fontKey` with `system.rasterFace` and `system.fonts.coords` to obtain the face and its matching variation coordinates.

## Reuse and scope

The system keeps shape plans by font, script and direction. Equal input with the same plan reuses a shape key after an exact byte comparison. Printable ASCII uses per-word shaping only when the font's active lookups prove it safe. Extended Latin letters and common punctuation can use that path when no layout table references the space glyph. Single-style Latin input with unchanged whitespace can also skip bidi analysis and the source-offset table. Set `plainWords` to false to force shaping whole segments. `glyphs.hits` and `glyphs.misses` count lookups. Set `glyphs.reuse` to false for fresh shaping with identical run boundaries. For incremental edits, initialize a `Paragraph.make(a)` and pass it to `system.reflow(&mut p, key, text, options)` or `reflowSpans` to reuse output buffers. Each successful call replaces its geometry. Discard its contents on error. Shape storage grows until `system.glyphs.clear()` or `system.release()`. The latter also releases the glyph store's buffers. Both invalidate prior shape keys. Rebuild paragraphs after clearing. Call `MaskCache.clear()` to discard cached raster data.

The default dictionary bundle covers Thai, Lao, Khmer and Myanmar. Set `--cfg ui_text_no_dictionary` to disable dictionary segmentation. The core Unicode line, script and bidi algorithms remain available.

The paragraph engine lays out runs along the inline axis. For vertical text, use [glyph paths](glyph_paths.silk) with `VerticalRl` or `VerticalLr`. CSS `text-orientation: upright` in a vertical writing mode requests top-to-bottom shaping. The path builder rotates sideways runs and keeps upright outlines unrotated. [Glyph checks](glyph_cases.silk) cover direction and clipped rendering for oversized glyphs.

`text-transform` uses the original's Unicode tables: simple uppercase for `uppercase` and `capitalize`, and simple case folding for `lowercase`. As in the original, a character whose mapping has another UTF-8 length stays as written, and there is no language-specific case mapping or synthetic bold or oblique. Unlike the original, `full-width` is applied. Tabs normalize to one space. Fragment edges are reshaped after fitting, and a discretionary hyphen or contextual substitution may change the final width. Carets inside ligatures and explicit bidi affinity remain approximate. Automatic measurement in `silkui.Tree` remains open. [The Chrome check](TASKS.md#visual-comparisons) compares fragment positions with Chromium, and `text_compare.py` compares the original Silk and Silk CLIs and benchmarks.

## Dynamic fonts and worker shaping

Pass local font bytes to `system.fonts.set.addFont` or declare a `FaceRule` with a family, descriptor and optional Unicode ranges. The application supplies bytes and keeps them alive as long as any worker or parent uses the face. Registering a style does not request a download. During layout the first uncovered request for an eligible rule changes it to `Loading`. Drain IDs through `takeWanted`, then provide bytes through `load` or call `markFailed`. A failed active rule can `retry` with another source. Call `setActive` to change eligibility or cascade order, and register new styles after the set generation changes. Inactive and reactivated rules keep their loaded data.

`collectShapeJobs` appends normalized input and byte spans for the paragraph. After collection, workers may call `fonts.shapePreparedReadOnly` with independent glyph scratch vectors and the same immutable font state. Commit the returned glyph slices through `insertPreparedShape` before laying out the paragraph. Treat each job and its byte buffer as a pair.

For independent layouts, `forkForWorker` copies the registered styles, face metadata, completed glyph cache and rule state into the supplied worker allocator. The font data remains borrowed. A snapshot costs time and memory proportional to the retained cache, so batch several paragraphs per fork. Keep the parent styles, faces and previous cache keys intact until the workers finish. Call `mergeWorker` on the parent and apply the resulting key and shape maps through `paragraph.remap` before drawing. The parent deduplicates entries and pending face requests across workers.

When `plainWords` is disabled, whole-run layout can reuse glyphs from existing lines and prefixes. Lookup analysis guards each split, including punctuation substitutions across spaces. `glyphs.taken` counts slices and `glyphs.continued` counts prefix reuses. Set `options.fullAnalysis` to run the full Unicode analysis even for simple Latin input.

[Tests](text_tests.silk) adapt the original unit tests. The Amiri and M PLUS subsets and OFL notices in [fonts/fixtures](../fonts/fixtures/) come from [the upstream test fonts](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/text/tests/fonts). Noto Sans and Roboto Flex use the shared [font fixtures](../fonts/fixtures/).

```sh
silk --root . --backend=direct -O3 -o /tmp/ui-text-tests silkui/text_tests.silk
/tmp/ui-text-tests
```

## Command line

Build the [fixture tool](text_cli.silk) and [benchmark](text_bench.silk) from the checkout root. The root build also has `ui-text-cli`, `ui-text-bench` and `ui-text-tests` targets.

```sh
for backend in direct llvm; do
  for tool in cli bench; do
    silk --root . --backend="$backend" -O3 -o "/tmp/ui-text-$tool-$backend" "silkui/text_$tool.silk"
  done
done
/tmp/ui-text-cli-direct <<'INPUT'
font fonts/fixtures/NotoSans-Regular.subset.ttf
font fonts/fixtures/Amiri-Regular.subset.ttf
fallback Amiri
style 1600 400 normal Noto Sans
block 22000 ltr start normal collapse 0
text Hello%20
open 0 isolate rtl
text %D9%85%D8%B1%D8%AD%D8%A8%D8%A7
close
close
INPUT
```

The UTF-8 input uses one command per line, following the upstream UI text test protocol. Lengths are hundredths of a CSS pixel. The line height is `normal` or a multiplier in hundredths. Style declarations accept pipe-separated families. Nested `open` commands accept an optional bidi mode and direction. Each `text` command contributes a distinct text node. The JSON `texts` array contains token runs in visual order, including node-relative byte ranges, placement, font and face keys, bidi levels and glyph counts. Discard output on a nonzero exit.

```sh
corpus=../modules/lib/fonts/modules/shape/bench/corpora/latin-prose.txt
font=fonts/fixtures/NotoSans-Regular.subset.ttf
/tmp/ui-text-bench-llvm verify-mount 'Noto Sans' "$corpus" 512 "$font"
/tmp/ui-text-bench-llvm fresh-labels 'Noto Sans' "$corpus" 4096 "$font"
/tmp/ui-text-bench-llvm stream 'Noto Sans' "$corpus" 512 "$font"
/tmp/ui-text-bench-llvm cold 'DejaVu Sans'
```

The benchmark samples the upstream deterministic word sequence. Mount uses 40-word paragraphs and labels use two words. Stream appends one word at a time and folds every 32nd layout into the rolling checksum. Use multiples of 32 for full timing windows. The `fresh-` prefix disables shape reuse. The `verify-` prefix replays the paragraphs or final stream state with reuse disabled, checks geometry and glyph checksums outside the timed interval, and exits nonzero on disagreement. Cold measures native font discovery and first layout. [facesForLine](text_tools.silk) parses just the matching face when it covers the entire startup string, falling back to the full collection otherwise.

Internal counters differ from the original Silk. `shapeCalls` counts nonempty lines, `plainLines` counts simple lines requiring no additional shaping after fitting, and `taken` or `continued` count cache hits. Verification reports simple versus other lines in the two cut columns and mismatching paragraphs in `wrong`. Silk times direct paragraph layout. The original Silk includes the CSS tree traversal. Both use the same column width and sum the positions of successive paragraphs in the geometry checksum.

## Reproducing the comparison

With the original modules checkout alongside this one, build its release tools and run the [comparison script](text_compare.py). On Linux the optional `taskset -c 2` prefix pins the processes to CPU 2.

```sh
(cd ../modules/silk-ui && $ORIGINAL_SILK build --release --backend llvm -p ui-text-cli -p ui-text-bench)
release=../modules/build/x86_64-unknown-linux-gnu/release
python3 silkui/text_compare.py \
  --cli "$release/ui-text-cli" /tmp/ui-text-cli-direct /tmp/ui-text-cli-llvm \
  --bench "$release/ui-text-bench" /tmp/ui-text-bench-direct /tmp/ui-text-bench-llvm
```

Both optimized backends matched all 475 runs from the 21 upstream Chrome comparison inputs against the original Silk CLI. The comparison requires exact node, range, face, key, bidi and glyph-count fields and allows 0.001 CSS px for geometry. It excludes execution counters.

The following medians came from seven rounds in rotating order on one pinned CPU in a shared Linux environment. The reference was the original Silk dev.122 with LLVM release optimization. Both Silk builds used `-O3`. Results are workload-specific and sensitive to other jobs on this host.

| Workload | Original Silk | Silk direct | Silk LLVM | Shared checksum |
| --- | ---: | ---: | ---: | ---: |
| 512 paragraphs, ms | 361.1 | 131.1 | 155.5 | 4243727447175294721 |
| 4096 labels, ms | 167.8 | 92.0 | 57.8 | 17722383361071952137 |
| 512 words, final window µs per append | 3153 | 1982 | 975 | 2427491089290285371 |

The stream's rolling checksum was 9335964031794851112 on all three builds. Startup timings were unstable. With 372 files and a warm filesystem cache, discovery plus first layout took 25.8, 23.1 and 35.1 ms respectively. A separate 31-round startup run gave 33.9, 29.1 and 25.1 ms. These measurements do not establish startup performance parity across machines or rule out regressions for other scripts or fonts.

The benchmark hashes the engine's native fragments, while the CLI splits contextual shapes at text-token boundaries for comparison. With 16 messages from `arabic.txt` and the Amiri subset, all three binaries emitted 3,967 glyphs. The original Silk reported 1,236 token runs and Silk reported 85 larger fragments on both backends. Their benchmark checksums differ. The Arabic fixtures pass at the CLI boundary. The whole Arabic corpus now matches too (below).

### Whole shaping corpora

`--corpora` lays out every line of nine upstream shaping corpora (`lib/fonts/modules/shape/bench/corpora`: latin-prose, arabic, mixed, cjk, devanagari, scripts, emoji, code, ui-labels) as one paragraph each, at 90, 220 and 600 px, with the Noto Sans, Amiri and M PLUS 1p subsets, and compares the original Silk's and Silk's CLI output line by line: glyph count, width and source range of every line, within 0.001 CSS px.

```sh
python3 silkui/text_compare.py --corpora ../modules/build/x86_64-unknown-linux-gnu/dev/ui-text-cli .silk-cache/out/ui-text-cli
```

All 978 paragraphs agree; 960 also split into the same runs. In the other 18, the original Silk itemizes a wrapped line's first token again from the line start, so leading punctuation joins the next word's run (for example `(धन्यवाद)!` as one run instead of three). Geometry is the same.

Two differences this comparison found are fixed: a character no face has draws as the `.notdef` of the first requested face, and with no requested face it stays with the face before it (the original Silk's itemizer keeps its selection), restarting at each script run; families passed as `TextStyle.fallbacks` (the CLI's `fallback` command) are fallbacks, not requested. A collapsible space is a line-break point only where UAX #14 allows a break after it, so `x ( y` and `cluster { low` no longer wrap after the bracket.

## Agreement and speed against the original Silk

Build the original `ui-text-cli` (dev) and `ui-text-bench` (release) in a sibling modules checkout with its pinned original Silk, then build the Silk targets with `--backend=llvm -O3`.

```sh
python3 silkui/text_compare.py --cli ../modules/build/x86_64-unknown-linux-gnu/dev/ui-text-cli .silk-cache/out/ui-text-cli
python3 silkui/text_compare.py --bench ../modules/build/x86_64-unknown-linux-gnu/release/ui-text-bench .silk-cache/out/ui-text-bench
```

On a shared Linux x86-64 host with the original Silk 0.1.0-dev.119 and Silk release 687, all 21 fixtures and 475 runs agreed within 0.001 CSS px. The benchmark checksums and the cold discovery counts (109 files) matched. Medians of seven rounds:

| Mode | Original Silk | Silk |
| --- | --- | --- |
| mount, 512 paragraphs | 57.6 ms | 18.7 ms |
| labels, 4,096 | 23.1 ms | 9.5 ms |
| stream, per append | 646 µs | 204 µs |
| cold discovery and first line | 2.4 ms | 1.5 ms |

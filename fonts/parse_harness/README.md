# Font parser differential harness

The standalone Silk CLI implements formats 1 through 9 in [the original Silk’s font dump specification](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/docs/dump-format.md). Build and run it from the repository root.

```sh
mkdir -p build
silk --root . --backend=direct -O3 -o build/font-parse-test-harness fonts/parse_harness/main.silk
build/font-parse-test-harness fonts/fixtures/NotoSans-Regular.subset.ttf
build/font-parse-test-harness --tables fonts/fixtures/Cantarell.subset.otf
build/font-parse-test-harness --layout fonts/fixtures/RobotoFlex.subset.ttf
build/font-parse-test-harness --variations fonts/fixtures/RobotoFlex.subset.ttf
(cd fonts/maintenance && silk task generate-aat)
build/font-parse-test-harness --aat build/fonts/aat/one.ttc
build/font-parse-test-harness --cff fonts/fixtures/Cantarell.subset.otf
build/font-parse-test-harness --model fonts/fixtures/RobotoFlex.subset.ttf
build/font-parse-test-harness --phase2 fonts/fixtures/ColrV1.ttf
build/font-parse-test-harness --all fonts/fixtures/Sbix.ttf
build/font-parse-test-harness --metrics fonts/fixtures/NotoSansCJK.subset.otf
```

Run the [model API assertions](model_tests.silk) with `python3 fonts/parse_harness/model_tests.py ../modules/lib/fonts`. The runner reads the original fixture bytes and exercises callback snapshots, Unicode and native mappings, batch filling and encoding keys.

Run the separate API assertions with `python3 fonts/parse_harness/suite_tests.py ../modules/lib/fonts`. The runner reads the original table bytes from the pinned original Silk checkout and checks both native backends. It covers glyph source order and conversion, feature selection, horizontal metrics, OS/2, outline recording, Apple morphology and kerning. The morphology lifetime check needs a Silk compiler that accepts shortening a borrowed subtable from `'static` to a generic lifetime.

| Option | Records emitted |
| --- | --- |
| Default | Format 1. File and TTC headers, each sfnt directory in original order, and per-tag lookup availability. |
| `--tables` | Format 2. Directory fields plus `head`, `maxp`, `MAXP`, `cmap`, `DMAP`, `hhea`, `HHEA`, `hmtx`, `HMTX`, `name`, `OS/2` and `post`. |
| `--layout` | Format 3. Core tables with shared references, GDEF, GSUB, GPOS and their layout and variation dependencies. |
| `--variations` | Format 4. Layout graph plus fvar, avar, HVAR, VVAR, MVAR, gvar, GVAR, glyf, vertical headers and metrics, VORG and resolved glyph data. |
| `--aat` | Format 5. Variation fields plus morx, mort, kerx, kern, trak, ankr, feat and ltag. |
| `--cff` | Format 6. Format 5 fields plus CFF and CFF2 dictionaries, subfonts, names, encodings, widths and control bounds. |
| `--model` | Format 7. Format 6 fields plus layout intersections, character maps, names and global and glyph metrics. |
| `--phase2` | Format 8. Format 7 observations plus baseline, device, metadata, color, bitmap, variable composite and math tables. |
| `--all` | Format 9. All tables and model observations, including source selection, source order probes and bitmap size probes. |
| `--metrics` | Silk’s `silk-metrics` extension to the directory protocol. Includes format 2’s non-cmap tables and adds `vhea`, `VHEA`, `vmtx` and `VMTX`. |

Output consists of LF-terminated key/value lines. Parse errors are part of the dump. A malformed collection face does not prevent later faces from being visited. The CLI exits with 0 for a complete dump including parse errors and 2 for usage or I/O failure. It buffers writes in 64 KiB chunks.

The core dump includes both stored metrics and derived probes, decoded Unicode and Mac Roman names, BCP-47 tags, cached and direct PostScript names, raw cmap records for formats 0, 2, 4, 6, 8, 10, 12, 13, 14 and 15, iterated mappings, independent lookups and subtable selection. Formats 2 and 8 have raw fields only, following the original reader. Formats 14 and 15 include both default and explicit Unicode variation mappings.

The layout dump visits each resolved view in field order. It emits a node ID on first encounter and a reference on reuse. IDs restart at each face. Cached byte ranges only apply within one top-level table and include the type and argument values used to interpret them. A bounded cache limits retained state. Records cover script and language selection, substitution and positioning lookups, conditions and feature variations, lookup variations, device records, class assignments and coverage ranges. The command writes raw GPOS value bytes alongside signed scalar and device observations.

The variation dump retains raw glyph instructions, components, tuple headers and serialized bytes. It expands the short and long location arrays separately for ordinary and extended tables. The [packed delta iterator](../tuple_deltas.silk) exposes explicit glyph positions and unscaled deltas. The harness evaluates tuples, item stores and metric adjustments at normalized coordinates 0, −0.5, +0.5 and +1. Evaluation covers every axis that the table declares, beyond 64 too.

The AAT dump includes OpenType and Apple kerning pairs, typed lookups, state machine classes and entries, morphology actions, kerning matrices, tracking values, anchor coordinates, feature settings and validated language tags. It restarts the graph cache before each independently addressed variable-length record, including equal-sized chains with different contents.

The CFF dump follows the top, font and private dictionaries and the global and local subroutine indexes. It preserves raw bytes and offsets alongside [decoded DICT entries](../cff_dict.silk). It resolves string IDs in both directions and evaluates each subfont and glyph at the same four locations as the variation dump. [Control bounds](../cff_bounds.silk) include cubic handles and apply the font matrices. Widths and bounds use signed 16.16 values. The reader accepts any number of normalized axes. Semantic INDEX and glyph probes cover up to 65,536 items plus the next index. The evaluator reports hint values without fitting outlines to a grid. It runs the arithmetic, storage and stack operators as the original does.

The model dump adds empty, sparse and consecutive glyph queries to each distinct coverage and class node. It checks [character mapping](../charmap.silk) and encoding cursors against scalar lookups and records both indexed and sequential [glyph names](../glyph_names.silk). [Global and glyph metrics](../model_metrics.silk) use the base outlines. Exact measurements retain signed 48.16 bits. The 16 ppem observations retain IEEE binary32 and signed 26.6 bits. The default instance uses an empty coordinate list. Variable fonts add three nonzero locations that set every axis. The harness caps mapping cursors at 1,114,112 entries and indexed glyphs and name cursors at 65,536, with additional glyph boundary observations.

Format 8 adds BASE, gasp, hdmx, STAT, meta, cvar, CPAL, SVG, DSIG, sbix, CBDT, CBLC, EBDT, EBLC, COLR, VARC and MATH. The [paint traversal](paints.silk) resolves gradients, transforms, clips, composites and the item variation store. Additional queries inspect [bitmap strike locations and payloads](../bitmap_strike.silk), [math constants, device corrections and kerning bands](../math_table.silk), and [variable composite components, transforms and sparse region scalars](../varc.silk). The model still selects base outlines.

Format 9 uses the [standard source order](../glyph_source_order.silk) for every glyph and location. Exact extents use the largest strike. Scaled observations select a strike at 16 ppem and propagate its extents into the vertical origin when the font has no stated origin. Additional probes check six explicit source orders and two requested sizes, 12 and 64 ppem. These probes include repeated glyph IDs when the font is small.

## Verification

```sh
python3 fonts/parse_harness/check.py
python3 fonts/parse_harness/check.py --build-reference ../modules/lib/fonts
python3 fonts/parse_harness/check.py --reference /path/to/silk/font-parse-test-harness
```

The first command needs only Python 3 and Silk. It builds direct and LLVM executables with `-O3` and compares their output to [frozen SHA-256 digests](expected.sha256). The other commands additionally compare each emitted byte against the corresponding observations from the original Silk executable. Set `SILK` and `SILKC` to select compilers. The source build copies the original packages to a temporary directory, builds them with the original Silk 0.1.0-dev.122 and removes them after the run. Use `--refresh` with a reference only when updating fixtures or the protocol.

The 86 fixtures include all bundled TTF and OTF subsets, TTCs with separate legacy and extended lists, truncated records, null offsets, duplicate tags, malformed names and format-specific cmap edge cases. Each backend emits 2,652 directory lines, 41,077 core-table lines, 28,973 metrics lines, 487,610 layout lines, 1,303,155 variation lines and 1,304,415 AAT lines across the set.

The checker also runs 2,650 layout probes, including truncated tables, all original GSUB and GPOS extension wrappers from the layout fixtures, shared offsets under distinct feature tags and malformed extended headers. It groups these as TTC faces with relocated directory entries to exercise face isolation and reduce process startup costs. Their complete format 3 outputs total 163,487 lines per backend. To inspect the individual fonts, run `silk task generate-layout` from `fonts/maintenance`. Output goes to `build/fonts/layout` in the repository root.

Another 608 variation probes exercise short and long tuple offsets, wide serialized data, reversed and empty glyph ranges, unaligned location tables, avar suffixes and both vertical header layouts. Their format 4 dumps total 43,615 lines per backend.

Run `silk task generate-aat` from `fonts/maintenance` to inspect the 68 collections under `build/fonts/aat`. Together they contain 8,551 faces and produce 1,941,545 format 5 lines per backend. Each collection groups the truncations and mutations of one seed. The original test tables include legacy and extended state machines, all six lookup formats, duplicate keys, malformed coverage flags, offsets and invalid UTF-8.

Use `python3 fonts/parse_harness/check.py --cff-only` to run format 6 independently with [frozen digests](cff.sha256). Add `--reference` or `--build-reference` to compare directly with the original Silk. The three bundled OTF subsets and 78 original Silk CFF/CFF2 fixtures produce 141,226 lines per backend. Run `silk task generate-cff` from `fonts/maintenance` to inspect the 78 fixtures under `build/fonts/cff`. The [CFF probe](cff_probe.silk) prints raw commands with hint events, widths and drawn outlines for every glyph in the line format of a matching probe built from the original Silk sources. With `--production` it adds the outlines of the `fonts.cff` renderer, and with `--programs` it runs standalone Type 1 or Type 2 programs. It serves differential fuzzing of mutated charstrings. Run `python3 fonts/parse_harness/cff_fuzz.py --build-reference ../modules/lib/fonts --mutations 2000 --programs 2000` to compare mutated fonts and random programs with the original, and add `--dicts` to also mutate Top, Font and Private DICTs. The mutated fonts include the 65 and 129 axis CFF2 fonts in `fonts/fixtures/axes`, and both probes evaluate every axis.

Use `python3 fonts/parse_harness/check.py --model-only` for all 14 bundled fonts and [format 7 digests](model.sha256), totaling 1,411,946 lines per backend. Add `--model-source ../modules/lib/fonts` to compare 17 original OpenType fixtures from the upstream model suite against [105,931 more lines](model-source.sha256). The cases include name-only and symbol fonts, negative variation advances, vertical metrics, compound outlines and variable CFF2.

Use `python3 fonts/parse_harness/check.py --phase2-only` for [format 8 digests](phase2.sha256) on the 14 bundled fonts, totaling 1,413,076 lines per backend. Add `--phase2-source ../modules/lib/fonts` for [16 original source cases](phase2-source.sha256), with 139,775 additional lines. Three standalone tables use a single-table sfnt container. These cases cover the available standard fonts and tables. There are no dedicated hdmx or DSIG examples in this set.

Use `python3 fonts/parse_harness/check.py --all-only` for [format 9 digests](all.sha256) of all 14 bundled fonts, totaling 1,415,889 lines per backend. Add `--all-source ../modules/lib/fonts` for the [33 model and phase 2 cases](all-source.sha256) and 254,399 further lines. The same mode checks [four synthetic fonts](wide_axes.py) with 65 and 129 axes against [their digests](wide.sha256). They cover avar2, HVAR, MVAR, GDEF, gvar and a CFF2 blend on axes past 64. The checker also confirms that the copies in `fonts/fixtures/axes` match the generator. To compare all 51 outputs directly with the unmodified original Silk driver, run

```sh
python3 fonts/parse_harness/check.py --all-only --all-source ../modules/lib/fonts --build-reference ../modules/lib/fonts
```

The pinned original Silk driver defaults to bitmap and color sources in format 9. When building a reference, the checker selects the original Silk’s public `GlyphSourceOrder.baseOutlines()` in the temporary model driver to reproduce formats 7 and 8. With an existing default-order reference, the four bundled sbix, CBDT and COLR fixtures and the optional phase 2 source cases use their frozen base-outline digests. Use `--build-reference ../modules/lib/fonts` to compare every field directly or refresh all model digests.

For 3,654 more probes from the pinned original Silk checkout, pass `--variation-source ../modules/lib/fonts`. The checker cuts tables at each short prefix and samples longer inputs at regular intervals, then compares [frozen digests](variation-prefixes.sha256). Use the same flag with `--reference` or `--build-reference` for direct comparison.

The reference currently emits format 9. The checker selects only the declared table families, expands shared cmap references into the independent records expected by format 2, and preserves every generated field and handwritten observation within that scope. It rejects process failures, truncation and traversal-limit markers. The format 3 comparison preserves all node IDs and shared references. Formats 4 through 7 renumber nodes around table families that appeared after VORG in later versions. The checker rejects unresolved references and duplicate IDs. Format 8 keeps all node IDs. Format 9 compares every byte of the complete dump, including node IDs, model observations and repeat probes.

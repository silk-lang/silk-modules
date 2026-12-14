# Font parser differential harness

The standalone Vel CLI implements the directory, core table, layout graph, variation and AAT protocols in [Silk’s font dump specification](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/docs/dump-format.md). Build and run it from the repository root.

```sh
mkdir -p build
vel --root . --backend=direct -O3 -o build/font-parse-test-harness fonts/parse_harness/main.vel
build/font-parse-test-harness fonts/fixtures/NotoSans-Regular.subset.ttf
build/font-parse-test-harness --tables fonts/fixtures/Cantarell.subset.otf
build/font-parse-test-harness --layout fonts/fixtures/RobotoFlex.subset.ttf
build/font-parse-test-harness --variations fonts/fixtures/RobotoFlex.subset.ttf
(cd fonts/maintenance && vel task generate-aat)
build/font-parse-test-harness --aat build/fonts/aat/one.ttc
build/font-parse-test-harness --metrics fonts/fixtures/NotoSansCJK.subset.otf
```

| Option | Records emitted |
| --- | --- |
| Default | Format 1. File and TTC headers, each sfnt directory in original order, and per-tag lookup availability. |
| `--tables` | Format 2. Directory fields plus `head`, `maxp`, `MAXP`, `cmap`, `DMAP`, `hhea`, `HHEA`, `hmtx`, `HMTX`, `name`, `OS/2` and `post`. |
| `--layout` | Format 3. Core tables with shared references, GDEF, GSUB, GPOS and their layout and variation dependencies. |
| `--variations` | Format 4. Layout graph plus fvar, avar, HVAR, VVAR, MVAR, gvar, GVAR, glyf, vertical headers and metrics, VORG and resolved glyph data. |
| `--aat` | Format 5. Variation fields plus morx, mort, kerx, kern, trak, ankr, feat and ltag. |
| `--metrics` | Vel’s `vel-metrics` extension to the directory protocol. Includes format 2’s non-cmap tables and adds `vhea`, `VHEA`, `vmtx` and `VMTX`. |

Output consists of LF-terminated key/value lines. Parse errors are part of the dump. A malformed collection face does not prevent later faces from being visited. The CLI exits with 0 for a complete dump including parse errors and 2 for usage or I/O failure. It buffers writes in 64 KiB chunks.

The core dump includes both stored metrics and derived probes, decoded Unicode and Mac Roman names, BCP-47 tags, cached and direct PostScript names, raw cmap records for formats 0, 2, 4, 6, 8, 10, 12, 13, 14 and 15, iterated mappings, independent lookups and subtable selection. Formats 2 and 8 have raw fields only, following the original reader. Formats 14 and 15 include both default and explicit Unicode variation mappings.

The layout dump visits each resolved view in field order. It emits a node ID on first encounter and a reference on reuse. IDs restart at each face. Cached byte ranges only apply within one top-level table and include the type and argument values used to interpret them. A bounded cache limits retained state. Records cover script and language selection, substitution and positioning lookups, conditions and feature variations, lookup variations, device records, class assignments and coverage ranges. The command writes raw GPOS value bytes alongside signed scalar and device observations.

The variation dump retains raw glyph instructions, components, tuple headers and serialized bytes. It expands the short and long location arrays separately for ordinary and extended tables. The [packed delta iterator](../tuple_deltas.vel) exposes explicit glyph positions and unscaled deltas. The harness evaluates tuples, item stores and metric adjustments at normalized coordinates 0, −0.5, +0.5 and +1. The renderer supports up to 64 axes and the harness uses the same coordinate bound for evaluation.

The AAT dump includes OpenType and Apple kerning pairs, typed lookups, state machine classes and entries, morphology actions, kerning matrices, tracking values, anchor coordinates, feature settings and validated language tags. It restarts the graph cache before each independently addressed variable-length record, including equal-sized chains with different contents.

## Verification

```sh
python3 fonts/parse_harness/check.py
python3 fonts/parse_harness/check.py --build-reference ../modules/lib/fonts
python3 fonts/parse_harness/check.py --reference /path/to/silk/font-parse-test-harness
```

The first command needs only Python 3 and Vel. It builds direct and LLVM executables with `-O3` and compares their output to [frozen SHA-256 digests](expected.sha256). The other commands additionally compare each emitted byte against the corresponding observations from the original Silk executable. Set `VEL` and `SILKC` to select compilers. The source build copies the original packages to a temporary directory, builds them with Silk 0.1.0-dev.122 and removes them after the run. Use `--refresh` with a reference only when updating fixtures or the protocol.

The 86 fixtures include all bundled TTF and OTF subsets, TTCs with separate legacy and extended lists, truncated records, null offsets, duplicate tags, malformed names and format-specific cmap edge cases. Each backend emits 2,652 directory lines, 41,077 core-table lines, 28,973 metrics lines, 487,610 layout lines, 1,303,155 variation lines and 1,304,415 AAT lines across the set.

The checker also runs 2,650 layout probes, including truncated tables, all original GSUB and GPOS extension wrappers from the layout fixtures, shared offsets under distinct feature tags and malformed extended headers. It groups these as TTC faces with relocated directory entries to exercise face isolation and reduce process startup costs. Their complete format 3 outputs total 163,487 lines per backend. To inspect the individual fonts, run `vel task generate-layout` from `fonts/maintenance`. Output goes to `build/fonts/layout` in the repository root.

Another 608 variation probes exercise short and long tuple offsets, wide serialized data, reversed and empty glyph ranges, unaligned location tables, avar suffixes and both vertical header layouts. Their format 4 dumps total 43,615 lines per backend.

Run `vel task generate-aat` from `fonts/maintenance` to inspect the 68 collections under `build/fonts/aat`. Together they contain 8,551 faces and produce 1,941,545 format 5 lines per backend. Each collection groups the truncations and mutations of one seed. The original test tables include legacy and extended state machines, all six lookup formats, duplicate keys, malformed coverage flags, offsets and invalid UTF-8.

For 3,654 more probes from the pinned Silk checkout, pass `--variation-source ../modules/lib/fonts`. The checker cuts tables at each short prefix and samples longer inputs at regular intervals, then compares [frozen digests](variation-prefixes.sha256). Use the same flag with `--reference` or `--build-reference` for direct comparison.

The reference currently emits format 9. The checker selects only the declared table families, expands shared cmap references into the independent records expected by format 2, and preserves every generated field and handwritten observation within that scope. It rejects process failures, truncation and traversal-limit markers. The format 3 comparison preserves all node IDs and shared references. Formats 4 and 5 renumber nodes around table families that appeared after VORG in later versions. The checker rejects unresolved references and duplicate IDs. Formats 6 through 9, including CFF and model observations, remain outside this comparison.

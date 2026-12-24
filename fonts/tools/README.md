# Font shaping tools

This package builds the three programs from the original Silk's `font-shape/tools` and `font-shape/bench`. Run these commands in `fonts/tools` using the Silk compiler configured for this repository.

```sh
silk build --target font-shape-space-separable --backend=direct -O3
silk build --target font-shape-word-safe --backend=direct -O3
silk build --target font-shape-bench --backend=direct -O3
bin=.silk-cache/out
font=../fixtures/NotoSans-Regular.subset.ttf
"$bin/font-shape-space-separable" "$font" 'AV fi 1/2'
"$bin/font-shape-word-safe" "$font"
"$bin/font-shape-word-safe" --words words.txt "$font"
"$bin/font-shape-bench" words "$font" words.txt 20 --single-sample
"$bin/font-shape-bench" flags-lines "$font" words.txt
"$bin/font-shape-bench" concat "$font" words.txt
```

- `font-shape-space-separable FONT [TEXT]` reports the space glyph, lookup reach, triggers and which UTF-8 byte offsets after spaces allow independent shaping.
- `font-shape-word-safe [--words TEXT] FONT...` inspects layout lookups and ASCII safety for Latin and Common. With a corpus it compares complete lines against separately shaped words and spaces, including lines filtered to the safe subset.
- `font-shape-bench MODE FONT[#FACE] TEXT [ITERATIONS [--single-sample]]` uses nonempty lines or space-delimited words. Each run reuses a growable buffer and plans keyed by script, direction and flags.

| Mode | Output |
| --- | --- |
| `lines`, `words` | Calls, glyphs, timing and checksum over IDs, byte clusters, both advances and both offsets. The default is the fastest of seven samples after warmup. `--single-sample` also emits elapsed nanoseconds on stderr |
| `dump-lines`, `dump-words` | One serialized glyph run per line |
| `flags-lines`, `flags-words` | Include glyph flags |
| `leans-lines`, `leans-words` | Also report Apple state machines that could depend on preceding input |
| `breaks`, `breaks-words`, `slices`, `slices-words` | Compare independently shaped fragments against the full run at safe cluster boundaries |
| `grow`, `concat` | Check incremental line growth and safe concatenation, including the amount of text reshaped |

The cut checks use the original Silk’s 4,096-byte limit per input and return exit code 1 on a wrong result. The programs use the Silk shaper’s renderable face parser. The [directory reader](../directory.silk) is available separately for incomplete fonts.

## Verify the programs

```sh
silk task check
silk task check --backend llvm
```

The check requires Python 3 and builds optimized executables. It checks 106 cases per backend against [the original Silk reference hashes](expected.sha256). Cases cover the bundled font subsets, errors, all fourteen modes, and seven generated Apple layout tables and three multi-lookup kerning fixtures. Timing fields vary and are validated separately. The exit code, glyph counts, checksums and other output are included in each hash. The word-safety reports substitute a stable checkout prefix before hashing.

For fresh comparisons, set `ORIGINAL_SILKC` and `SILK` to absolute compiler paths or put `silkc` and `silk` on PATH. The following example assumes sibling `modules` and `silk-modules` checkouts.

```sh
base=../../../modules/lib/fonts
python3 -B compare.py --build-reference "$base" \
  --corpora "$base/modules/shape/bench/corpora" --rounds 7 --iterations 20
```

The script copies the required original Silk sources to a temporary directory, builds them and compares unmodified output before checking frozen hashes. Alternatively, `--reference DIR` uses three existing binaries of the same names. Use a release build for timings. The script builds the LLVM programs with `-O3 -flto=thin`, because the original Silk's `--release` also links with ThinLTO. Without it, calls between modules, including the standard library's Unicode tables, are not inlined, and scripts lines takes about 8% longer than the original Silk. Only `--refresh` with a live reference replaces the checked-in hashes.

The optional corpus run checks all ten upstream text files in line and word modes, alternates execution order, and reports median elapsed milliseconds per pass. It uses the bundled Noto Serif, Noto Sans, Amiri and M PLUS subsets. These fonts lack coverage for some scripts and the AAT corpus uses a Latin OpenType font. Use dedicated fonts with the standalone program to measure script-specific performance. Run timings on an idle host.

To repeat the original Silk’s fifteen original font and corpus combinations, use its checksum-pinned font download. This also compares 13,456 pair runs for each of the four Latin fonts. Add `--harfrust` with the directory containing `tests/shaping` to run the Apple layout checks.

```sh
bench="$base/modules/shape/bench"
fonts_dir="$PWD/../../build/font-benchmark-fonts"
sh "$bench/fetch-fonts.sh" "$fonts_dir"
python3 -B compare.py --build-reference "$base" --corpora "$bench/corpora" \
  --fonts "$fonts_dir" --harfrust "$base/modules/shape/test-data/harfrust/harfrust"
```

All timed comparisons first check the serialized glyph positions and flags. The [pinned HarfRust inputs](../README.md#compare-line-by-line-shaping) supply 41 Apple layout fonts. The script extracts the texts used with each font and runs seven modes per font, including boundary flags, break and slice checks, growth and concatenation. The standalone programs can also be used with the original `run.sh` by setting `BENCH` to the absolute path of the Silk executable.

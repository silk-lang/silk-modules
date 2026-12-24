# ui-bench-chat

The first layout of the original [chat-1000 benchmark](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/bench/chat).
Run from this directory with a self-hosted Silk compiler.

```sh
silk run --backend=llvm -O3 -- --runs 7 --paint
silk run --backend=direct -O3 -- --fresh --no-timing
silk run -O3 -- --fonts fonts
node scripts/generate.mjs --check
python3 check.py
```

[The benchmark](main.silk) builds a fresh 30,625-node SilkUI tree with
13,045 text nodes in a 1040 × 720 viewport. The 125 image leaves take
their dimensions from CSS. Each sample starts with a new style cache,
text system, paragraph cache and glyph store. File I/O and CSS compilation
precede the timed phases.

- `--runs N` takes 1–256 samples and prints medians, including separate
  medians for the total layout and text phases.
- `--paint` also rasterizes visible glyphs and composites the first frame
  with the SilkUI CPU painter. The benchmark checks that painting requires
  no further text shaping.
- `--fresh` disables the paragraph and glyph caches. It preserves the
  same word boundaries and line-breaking decisions.
- `--no-timing` omits provider clock reads. The outer style, layout and
  optional paint timers remain active.
- `--fonts DIR` loads the four named faces from a different directory.
  The bundled fonts retain the [Inter](fonts/LICENSE-Inter.txt) and
  [JetBrains Mono](fonts/LICENSE-JetBrainsMono.txt) licenses.

The [fixture generator](scripts/generate.mjs) uses the upstream PRNG and
node ordering. Run it without arguments to regenerate the checked-in
transcript or pass a message count for a different workload. Restore the
1,000-message fixture before running [the checks](check.py).

Silk compiles the source bench.css and chat.css with its CSS compiler.
The original Silk's precompiled sheet format differs. The first layout pass obtains
the available widths from flex and grid. The second applies paragraph
measurements. The cache matches exact bytes, font style, width, wrapping
and whitespace. The analysis and shaping counters cover paragraphs that
actually reached the text provider. A glyph store hit can reuse an entire
run or one independently shapeable word.

## Validation

The optimized Direct and LLVM backends reproduce the upstream checksum
`0x69a01e8ce1e1779f` across 750,901 glyphs and 258,443 text fragments.
[The checks](check.py) require those values with the caches enabled and
disabled. The hash covers the source ranges, positions, sizes, bidi levels,
font faces and each glyph's ID, cluster, position and advance. The CPU
painter renders the two-stop avatar gradient using a shared 32 × 32 image.
The checksum excludes painted pixels, and pixel parity is unverified.

For a direct comparison, pass the upstream release executable and both
Silk executables to [compare.py](compare.py). It rotates execution order,
checks the checksum and uses the same fonts and arguments for all three.

```sh
silk build --backend=direct -O3
cp .silk-cache/out/ui-bench-chat .silk-cache/out/chat-direct
silk build --backend=llvm -O3
python3 compare.py "$SILK_CHAT" .silk-cache/out/chat-direct .silk-cache/out/ui-bench-chat
```

On a shared x86-64 Linux host pinned to one logical CPU, the median of
nine rounds with two layouts per process and `--no-timing` was as follows.

| Build | CPU per layout including setup | Style and layout wall time |
| --- | ---: | ---: |
| Original Silk release | 678.04 ms | 689.23 ms |
| Silk Direct -O3 | 570.88 ms | 542.64 ms |
| Silk LLVM -O3 | 494.80 ms | 457.32 ms |

Shared load affects wall times. Setup and cache boundaries differ. The original Silk
reads its compiled stylesheet and creates a fresh font collection per
layout. Silk compiles the CSS and parses fonts once per process. Every
layout creates a fresh tree and text system. Provider counters reflect
each implementation's caching and shaping decisions.

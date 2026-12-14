# ui-bench-chat

The first layout of the original [chat-1000 benchmark](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/bench/chat).
Run from this directory with a self-hosted Vel compiler.

```sh
vel run --backend=llvm -O3 -- --runs 7 --paint
vel run --backend=direct -O3 -- --fresh --no-timing
vel run -O3 -- --fonts fonts
node scripts/generate.mjs --check
python3 check.py
```

[The benchmark](main.vel) builds a fresh 30,625-node SilkUI tree with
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

Vel compiles the source bench.css and chat.css with its CSS compiler.
Silk's precompiled sheet format differs. The first layout pass obtains
the available widths from flex and grid. The second applies paragraph
measurements. The cache matches exact bytes, font style, width, wrapping
and whitespace. The analysis and shaping counters cover paragraphs that
actually reached the text provider. A glyph store hit can reuse an entire
run or one independently shapeable word.

## Validation

Both optimized backends produced 750,902 glyphs in 259,739 fragments and
checksum `0xfc1080909ced145b` with and without reuse. The source project
reports `0x69a01e8ce1e1779f`. The hash includes fragment boundaries and
geometry as well as glyphs. The exact cause of the difference remains
unverified. The Vel path records separately shaped words as distinct
fragments. CPU painting also omits the gradient on the assistant avatar.

On the shared Linux host, caching paragraphs and equivalent font styles
and reserving paragraph storage reduced shaper calls from 9,182 to 6,097
with the same Vel checksum. In five alternating before/after process
pairs using LLVM -O3, two runs per process with `--no-timing`, median CPU
time per run including setup fell from 627.3 ms to 527.5 ms. Shared CPU
load varied. Performance against Silk on the same machine is unverified.

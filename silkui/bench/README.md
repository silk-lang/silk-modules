# SilkUI workloads

This Silk package runs the 98 workloads named by
[ui-bench](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/bench).
Build and test from this directory.

```sh
silk build --target ui-bench --backend=llvm -O3 --cfg allocChecks
sh check.sh
.silk-cache/out/ui-bench --quick showcase Cards
.silk-cache/out/ui-bench --iterations 50 'trees::Text.ellipsis_long_line[Bytes=360K]'
```

Both Direct and LLVM execute the smoke set. Preparation and setup are outside
the measured body. The regular profile uses nine samples and two warmups.
The quick profile uses five samples and one warmup. Smoke runs exactly once.
Filters are substrings except for the exact name required by `--iterations`.

* The star grid uses 250 auto rows, each with four fractional columns.
  Strictly contained cards relayout only the affected 81-node subtree.
* The log-line workload keeps ten immutable text variants alive because
  SilkUI borrows text. Each timed edit replaces a 360 KiB text value, shapes
  the visible prefix and ellipsis, runs layout and assembles glyph masks.
  Input construction is outside the measured loop, unlike the original Silk.
* The showcase uses all 241 nodes, 94 attributes and 39 animations from the
  pinned fixture. It cascades the decoded Tailwind sheet, lays out at
  1040 × 720 and builds a device scene at 2× with retained glyph tiles.
  Each measured frame advances the transforms and opacity by 1/60 second.
  `python3 generate_showcase.py /path/to/modules` regenerates the data
  tables from the upstream tree and version 8 stylesheet.

These are Silk workloads. The declarative benchmark uses Silk's diff planner,
the text paths use bundled Noto subsets and the showcase uses simplified
colors, typography, mask and filter effects. The workloads do not assert
pixel equivalence or directly comparable timings across languages.

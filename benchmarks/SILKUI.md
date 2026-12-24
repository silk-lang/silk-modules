# Silk UI against the original Silk

Measured on 2026-12-17 at silk-modules `2233566` with Silk release 687 (LLVM, `-O3`) and the
pinned original Silk `0.1.0-dev.119+69cd26ea5991` (`--release`) on the original Silk modules checkout `f87d615`.
Linux x86-64, a 4-core cloud container. These are single medians on a shared host: run to run,
the original Silk medians moved by up to 2× on some workloads, so treat ratios between 0.5 and 2 as noise
and read the large ones.

Two suites:

- **ui-bench**: the 98 workloads of upstream `silk-ui/modules/bench` and their Silk port in
  [`silkui/bench`](../silkui/bench/). [`silkui_uibench.py`](silkui_uibench.py) runs both programs
  one after the other per workload on one CPU and writes [`silkui-uibench.csv`](silkui-uibench.csv).
- **xbench cpu suite**: the four windowless scenes of upstream `silk-ui/xbench`, run by the
  unmodified upstream runner, with [`silk-direct`](../silkui/xbench/), the Silk port of `silk-direct`.

## ui-bench

Rerun Dec 17 19:30 UTC on main bfd3daf (after PR 254, silkui layout on css_layout) with Silk 715,
LLVM -O3, `taskset -c 3`. 94 workloads ran on both (the original Silk's `showcase::animate` fails on a stale
upstream fixture). Silk is faster on 76, within 0.8 to 1.25× on 8 and slower on 10: the six
`trees::Propagation` rows, whose the original Silk steady numbers do no work (see the table), and four below.

The Silk port does not do the same work everywhere, so read each ratio with its workload:

- The tree workloads (`trees::*`, `layout_subsystem::*`) set precomputed `layout.Style` values
  instead of CSS declarations, and most text has fixed measurements instead of shaping. Silk's
  large wins there (`Lifetime.*` 5 to 300×, `PanelMeasureArrange.canvas`, `ellipsis_long_line`)
  are partly work it skips.
- The stylesheet workloads (PR 230) and the `stylesheets::Inline.*` and `trees::Propagation.*`
  workloads (Dec 17) style the tree through `silkui.styled.Styled`, as the original Silk's tree does. Inline
  rows set inline declarations; their hover background is one `!important` sheet rule, standing in
  for upstream's `setStyleFor(Hover)`. Propagation builds the 2,000-tile wall from inline
  declarations and lays it out with `Shaping.frame`, so labels are shaped from their inherited
  fonts. Rows in the table below that predate this still describe the old app-side styling.
- The stylesheet `idle` check used to verify every row on each frame. It now checks the same five
  rows as the original Silk, which made `idle` go from 15 to 460× slower to about 6× faster.

| Group | Original Silk | Silk LLVM | Silk ÷ the original Silk | Why |
|---|---:|---:|---:|---|
| `trees::Propagation.*` (inherited font, colour, visibility, direction on 12,000 nodes, through Styled and Shaping since Dec 17) | first step: 51–63 ms family, weight, visibility, direction; 37 ms size; 9–13 ms colour | 8.8–9.1 ms (four rows); 2.3 ms size; 2.9 ms colour (main 751b041, after PR 279) | ≈0.15–0.33× | Compared against the original Silk's first step (`ui-bench --iterations 1`), median of 3. The original Silk's steady steps (10–14 µs) do no work: the styling thread found the canvas keeps its stale computed value after the second flip, so later steps resolve one node and skip layout. Every Silk step restyles, reshapes and lays out, and checks that the change reached the tiles. The CSV keeps the steady original Silk numbers |
| `stylesheets::Tailwind.has_class` | 0.44 ms | 0.76 ms | 1.73× | Was 1.03× before PR 254 (Silk 0.40 ms); reported to the layout thread |
| `ScrollAnchoring.resize_above` (2,000 rows) | 0.45 ms | 0.76 ms | 1.68× | Was 1.02× before PR 254; reported to the layout thread |
| `stylesheets::Tailwind.append_row` | 2.2 ms | 3.5 ms | 1.61× | Was 2.66× |
| `SizeChange.stretch_stack` | 0.24 ms | 0.32 ms | 1.35× | Was 0.67× before PR 254; reported to the layout thread |
| `Tailwind.custom_property`, `Tailwind.style_row` | 0.46–0.47 ms | 0.53–0.55 ms | 1.14–1.17× | |
| `trees::Cards.resize_one_row` (one row in 200 × 40 cards) | 8.4 µs | 0.33 µs | 0.04× | Was 774× on Dec 16, when Silk relaid out the whole column |
| `Invalidation.resize_one_leaf`, `SizeChange.canvas` | 0.15–0.50 ms | 0.04–0.37 ms | 0.24–0.75× | Were 1.82× and 1.48× before PR 254 |
| `ScrollAnchoring.scroll_by` (2,000 rows) | 90 ns | 60 ns | 0.68× | Lazy `Tree.scrollTo` (PR 231) |
| Every other stylesheet, Inline, `Lifetime`, `Text` and `declarative` row | | | 0.000004–1.03× | |

The full table, with least times, is [silkui-uibench.csv](silkui-uibench.csv).

## xbench cpu suite

Rerun Dec 17 16:30 UTC on main ffb560b with Silk 715: three runs each (one cold), mean of the two
warm runs, `taskset -c 0-2`. Wall ms per frame; memory is PSS. Node counts and driver frame counts are
equal in every scene.

| Scene | Measure | silk-direct | silk-direct |
|---|---|---:|---:|
| feed (61,176 nodes) | first paint | 714 ms | 467 ms |
| | scroll | 1.74 | 0.09 |
| | sweep | 45.7 | 0.98 |
| | memory loaded / swept | 284 / 288 MB | 261 / 263 MB |
| wall (2,897 nodes) | first paint | 74 ms | 32 ms |
| | update | 11.4 | 7.95 |
| | pan | 0.02 | 0.00 |
| | memory loaded / end | 59 / 65 MB | 23 / 24 MB |
| stream (18,231 nodes) | first paint | 318 ms | 155 ms |
| | stream | 18.0 | 8.69 |
| | memory loaded / streamed | 143 / 147 MB | 92 / 97 MB |
| churn | first paint | 13 ms | 17 ms |
| | grow-1 / 2 / 3 | 194 / 206 / 182 | 44 / 36 / 38 |
| | memory base | 33 MB | 15 MB |
| | memory empty-1 / 2 / 3 | 185 / 200 / 217 MB | 257 / 271 / 271 MB |

[The silk-direct README](../silkui/xbench/README.md) lists every difference from `silk-direct`.
The main ones: the app cascades styles itself, does its own inline formatting, rasterizes glyphs
at scale 1 and runs on one thread.

Where Silk is behind:

- **Churn memory after a clear**: 257-271 MB against the original Silk's 185-217. Node slots and glyph pages
  the tree has touched stay resident after the nodes go. Start-up no longer fills the node pools
  (PR 251: first paint 55 to 17 ms, base memory 130 to 15 MB), and scrolling is lazy (PR 231), so
  scroll and pan are now well below the original Silk.
- **Shaping** is about a quarter of `feed`: `Analysis.analyze`, `FontState.fallback` and the cmap
  lookups in `fonts/parse.silk`.

## Reproduce

```sh
# Silk (in the modules checkout; refresh the compiled sheets first)
(cd silk-ui/modules && node bench/scripts/compile-stylesheet.mjs)
(cd silk-ui && $ORIGINAL_SILK build --release --manifest-path modules/bench/silk.toml)
# Silk (from the silk-modules root)
(cd silkui/bench && silk build --target ui-bench --backend=llvm -O3)
taskset -c 3 python3 benchmarks/silkui_uibench.py --modules ../modules > benchmarks/silkui-uibench.csv
```

For the xbench scenes, build `silk-direct` and `silk-direct` as the
[silk-direct README](../silkui/xbench/README.md) describes, then:

```sh
cd silkui/xbench
taskset -c 0-2 python3 runner/xbench_silk.py --xbench ../../../modules/silk-ui/xbench \
  run --suite cpu --runs 3 --apps silk-direct,silk-direct --scenes feed,wall,stream,churn
python3 runner/table.py
```

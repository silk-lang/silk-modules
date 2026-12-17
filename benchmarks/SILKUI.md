# Silk UI against Silk

Measured on 2026-12-17 at vel-modules `2233566` with Vel release 687 (LLVM, `-O3`) and the
pinned Silk `0.1.0-dev.119+69cd26ea5991` (`--release`) on the Silk modules checkout `f87d615`.
Linux x86-64, a 4-core cloud container. These are single medians on a shared host: run to run,
Silk medians moved by up to 2× on some workloads, so treat ratios between 0.5 and 2 as noise
and read the large ones.

Two suites:

- **ui-bench**: the 98 workloads of upstream `silk-ui/modules/bench` and their Vel port in
  [`silkui/bench`](../silkui/bench/). [`silkui_uibench.py`](silkui_uibench.py) runs both programs
  one after the other per workload on one CPU and writes [`silkui-uibench.csv`](silkui-uibench.csv).
- **xbench cpu suite**: the four windowless scenes of upstream `silk-ui/xbench`, run by the
  unmodified upstream runner, with [`vel-direct`](../silkui/xbench/), the Vel port of `silk-direct`.

## ui-bench

95 workloads ran on both (Silk's `showcase::animate` fails on a stale upstream fixture, and two
Vel workloads have no Silk counterpart in this build). Vel is faster on 50, within 0.8 to 1.25×
on 8 and slower on 37, of which 30 by more than 2×.

The Vel port does not do the same work everywhere, so read each ratio with its workload:

- The tree workloads (`trees::*`, `layout_subsystem::*`) set precomputed `layout.Style` values
  instead of CSS declarations, and most text has fixed measurements instead of shaping. Vel's
  large wins there (`Lifetime.*` 5 to 300×, `PanelMeasureArrange.canvas`, `ellipsis_long_line`)
  are partly work it skips.
- The stylesheet workloads (PR 230) and the `stylesheets::Inline.*` and `trees::Propagation.*`
  workloads (Dec 17) style the tree through `silkui.styled.Styled`, as Silk's tree does. Inline
  rows set inline declarations; their hover background is one `!important` sheet rule, standing in
  for upstream's `setStyleFor(Hover)`. Propagation builds the 2,000-tile wall from inline
  declarations and lays it out with `Shaping.frame`, so labels are shaped from their inherited
  fonts. Rows in the table below that predate this still describe the old app-side styling.
- The stylesheet `idle` check used to verify every row on each frame. It now checks the same five
  rows as Silk, which made `idle` go from 15 to 460× slower to about 6× faster.

| Group | Silk | Vel LLVM | Vel ÷ Silk | Why |
|---|---:|---:|---:|---|
| `trees::Propagation.*` (inherited font, colour, visibility, direction on 12,000 nodes, through Styled and Shaping since Dec 17) | 10–14 µs steady (first steps 4–28 ms) | 9–76 ms (main 55ac3fd) | ≈700–5,800× steady | Silk's steady number is cache reuse: the canvas alternates between two styles it has seen, so its text inherit cache, lenders and layout cache answer after the first flips. Every Vel step restyles, reshapes and lays out; after PR 242 colour is about 10 ms, family 30 ms, direction 76 ms. Compare first steps with Silk's 4–28 ms |
| `stylesheets::Inline.*` (through Styled since Dec 17) | | | 0.11–6.9× | `style_row` 6.9× and `append_row` 2.0× pay a whole-tree restyle, `hover` 1.33×; the rest are faster |
| `trees::Cards.resize_one_row` (one row in 200 × 40 cards) | 11.6 µs | 9.0 ms | 774× | Vel lays out the whole column unless the cards have `contain: strict` (then 2.5×) |
| `ScrollAnchoring.scroll_by` (2,000 rows) | 90 ns | 9.1 µs | 101× | `Tree.scrollTo` moved the bounds of every node under the scroller; 56 ns (0.6×) since PR 231 |
| Tailwind, Owl, Zebra, SpaceY `theme` | 2.4–15 ms | 68–424 ms | 22–44× | App-side cascade of every element, no shared styles |
| Tailwind, Owl, Zebra, SpaceY `create` | 20–47 ms | 62–397 ms | 2.8–10× | Same |
| `style_row`, `has_class`, `attribute`, `custom_property`, `hover`, `focus_within` | 0.36–1.0 ms | 0.8–2.8 ms | 1.4–7.3× | Same |
| `Invalidation.resize_one_leaf` | 0.79 ms | 1.25 ms | 1.6× | |
| `declarative::ViewBenchmark.*` | 0.13–0.68 ms | 13–66 µs | 0.04–0.15× | |
| Other `layout_subsystem::*` | | | 0.4–1.5× | |

The full table, with least times, is [silkui-uibench.csv](silkui-uibench.csv).

## xbench cpu suite

Three runs each (one cold), medians, `taskset -c 0-2`. Wall ms per frame (CPU ms per frame in
brackets where recorded); memory is PSS. Node counts and driver frame counts are equal in every scene.

| Scene | Measure | silk-direct | vel-direct |
|---|---|---:|---:|
| feed (61,176 nodes) | first paint | 912 ms | 479 ms |
| | scroll | 1.79 (1.78) | 1.44 |
| | sweep | 51.0 (50.6) | 3.16 |
| | memory loaded / swept | 286 / 289 MB | 263 / 265 MB |
| wall (2,897 nodes) | first paint | 94 ms | 34 ms |
| | update | 12.5 (17.7) | 7.00 |
| | pan | 0.02 (0.02) | 0.01 |
| | memory loaded / end | 59 / 64 MB | 24 / 26 MB |
| stream (18,231 nodes) | first paint | 315 ms | 156 ms |
| | stream | 19.8 (19.7) | 9.21 |
| | memory loaded / streamed | 141 / 145 MB | 106 / 109 MB |
| churn | first paint | 16 ms | 53 ms |
| | grow-1 / 2 / 3 | 210 / 227 / 213 | 48 / 47 / 50 |
| | memory base | 33 MB | 130 MB |
| | memory empty-1 / 2 / 3 | 183 / 203 / 215 MB | 269 / 352 / 420 MB |

[The vel-direct README](../silkui/xbench/README.md) lists every difference from `silk-direct`.
The main ones: the app cascades styles itself, does its own inline formatting, rasterizes glyphs
at scale 1 and runs on one thread.

Where Vel is behind:

- **Scrolling**: vel-direct now paints a scroller's content in a scroll group with a 720 px band
  and moves only the group's offset while the view stays in the band, as Silk's retained paint
  does. `pan` went from 3.87 to 0.01 ms a frame and feed `scroll` from 2.28 to 1.44. What remains
  is `Tree.scrollTo`, which moves the bounds of every node under the scroller (also the cause of
  the 101× in `ScrollAnchoring.scroll_by`). The vel-direct numbers above for feed, wall and stream
  are from the run with scroll groups; churn and Silk are from the run before.
- **Churn memory**: nothing is given back after a clear. `GlyphStore` in `silkui/text_store.vel`
  never evicts and freed node slots keep their buffers. The fixed node slots also explain the
  130 MB base.
- **Shaping** is about a quarter of `feed`: `Analysis.analyze`, `FontState.fallback` and the cmap
  lookups in `fonts/parse.vel`.

## Reproduce

```sh
# Silk (in the modules checkout; refresh the compiled sheets first)
(cd silk-ui/modules && node bench/scripts/compile-stylesheet.mjs)
(cd silk-ui && silk build --release --manifest-path modules/bench/silk.toml)
# Vel (from the vel-modules root)
(cd silkui/bench && vel build --target ui-bench --backend=llvm -O3)
taskset -c 3 python3 benchmarks/silkui_uibench.py --modules ../modules > benchmarks/silkui-uibench.csv
```

For the xbench scenes, build `silk-direct` and `vel-direct` as the
[vel-direct README](../silkui/xbench/README.md) describes, then:

```sh
cd silkui/xbench
taskset -c 0-2 python3 runner/xbench_vel.py --xbench ../../../modules/silk-ui/xbench \
  run --suite cpu --runs 3 --apps silk-direct,vel-direct --scenes feed,wall,stream,churn
python3 runner/table.py
```

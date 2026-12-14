# Layout

A Vel port of the core algorithms from [Silk css-layout](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/layout), under its [MIT license](LICENSE). The engine computes horizontal CSS box geometry in caller-owned memory. A single import provides the tree, computed styles, measurements and line fitting. Font shaping and CSS parsing are optional.

## Start with a row

The upstream sidebar example uses a 300 px flex row with a fixed 100 px sidebar and a growing main area.

```vel
import layout { Node, Tree, Style, Display, Dimension, NO_NODE }

fn main() -> i32 {
  nodes: [3]Node = {};
  row := Style.sized(300, 200);
  row.display = Display.Flex;
  t := Tree.make(nodes[..], row);

  side := Style.make();
  side.width = Dimension.px(100);
  if (t.append(0, side) == NO_NODE) return 1;

  mainArea := Style.make();
  mainArea.flexGrow = 1;
  content := t.append(0, mainArea);
  if (content == NO_NODE || !t.compute(800, 600)) return 2;
  box := t.sourceBounds(content);
  if (box.x != 100 || box.width != 200 || box.height != 200) return 3;
  return 0;
}
```

The root is node zero. Append children to any existing parent. IDs remain stable until you rebuild the tree. `append` returns `NO_NODE` for invalid parents, exhausted storage, text parents and nesting past 256 levels. For larger documents, use an arena as shown in [bench.vel](bench.vel). Nodes hold styles, measurements, scratch space and cached layout.

Use `Style.make()` for defaults, including content-box sizing, zero margins and a flex shrink factor of one. Use `Dimension.px(12)`, `Dimension.percent(0.5)`, `Dimension.calc(-8, 0.5)` or `Dimension.automatic()`. The calc example represents 50% minus 8 px. Supply finite numeric inputs and nonnegative gaps. [style.vel](style.vel) lists all fields.

Check the boolean result of each compute before reading geometry. `sourceBounds(id)` returns the border box in viewport coordinates and `contentBounds(id)` subtracts padding and border. Hidden nodes and invalid IDs return zero rectangles. Updates via `setStyle`, `setMeasurement` and `setText` invalidate ancestors. `tree.stats.laidOut` and `tree.stats.reused` count box layout calls and constraint cache hits. Reuse of a single parent skips its subtree. Positions are stored relative to their containing box so a reused subtree can move.

## Supported layout

- Block boxes support automatic widths and heights, min/max bounds, padding, borders, percentages, adjoining margin collapse across siblings, empty boxes and parent edges, horizontal auto margins and aspect ratios. Atomic inline blocks, flex and grid boxes wrap at box boundaries and align their baselines. Relative, absolute, fixed and sticky positioning support physical insets.
- Flexbox supports row and column directions, RTL, order, reversal, multiline wrapping, gaps, automatic minimums, auto margins, first and last baseline groups and alignment. The flexible length algorithm repeatedly freezes clamped items and redistributes remaining space with scaled shrink weights and fractional factors.
- Grid supports row and column flow, dense or sparse packing, explicit placement, spans, gaps, fixed, percent, auto, fractional and pixel-minimum flexible tracks. Linear row-major placement with fixed column counts supports up to 1,024 rows and 64 columns. The occupancy map for explicit placements, spans, column flow and collapsed tracks supports up to 64 tracks per axis including implicit tracks. Invalid spans, out-of-range templates and overflow of the occupancy map make the compute fail.

For four equal grid columns set `style.columns = Template.repeat(4, Track.minmax(0, 1))`. For heterogeneous tracks use `Template.range(start, count)` and pass a shared track slice to `tree.computeWithTracks(width, height, tracks)`. Set `style.rows.implicit` or `style.columns.implicit` to change automatic track sizing. A child uses one-based `gridColumn` and `gridRow` starts, with zero selecting auto placement. Both spans default to one.

## Responsive grids

`Template.autoRepeat(Track.minmax(20, 1), Repeat.Fit)` generates as many columns as fit at a minimum of 20 pixels, collapses unoccupied tracks and shares the remaining space among the occupied tracks. Use `Repeat.Fill` to retain empty tracks. For a repeated subrange of a heterogeneous template, set `mode`, `repeatStart` and `repeatCount` on a `Template.range` containing one copy of the pattern. `implicitStart` and `implicitCount` select a cyclic list of implicit track sizes from the shared track buffer. Leading implicit tracks cycle backwards. Auto-repeat on either axis remains limited to 64 tracks before collapsing empty tracks.

Use `columnLines` and `rowLines` for signed CSS lines. Positive numbers count from the start, negative numbers from the end of the explicit grid, and zero means auto. For example, `GridLines { -2, -1, false }` selects the last explicit track. Set `spanned` for an explicit span with one definite line and specify its length in `columnSpan` or `rowSpan`. A positioned grid resolves absolute descendants against existing grid lines without creating extra tracks. An automatic edge on an absolute child reaches the padding edge.

Grid sizing supports fixed and percentage `minmax` limits, fractional tracks, percentage gaps, equal-span planned increases and safe overflow alignment. `intrinsicGridWidth` selects intrinsic inline sizing, with `minContentWidth` selecting the lower growth constraint. These probes are partial for nested, measured and percentage-dependent content. The [CSS adapter](../css/README.md#grid-track-storage) parses these values directly from declarations.

## Scrolling and sticky positioning

After layout, call `tree.setViewportScroll(x, y)` with the used viewport scroll offsets in CSS pixels. The host chooses the scroll range. Bounds queries translate normal content, leave fixed boxes anchored to the viewport and move sticky boxes and their descendants within the containing content box. No layout or text measurement runs when the offsets change.

Set a non-root style to `Position.Sticky` and use, for example, `style.inset.top = Dimension.px(8)` to hold its top edge eight pixels from the viewport until the containing block ends. Percentage insets resolve against the nearest scrollport. The engine allows the sticky view rectangle to grow at logical end for oversized boxes. For a nested scroll container, set `overflowX` or `overflowY` to `Overflow.Scroll`, `Auto` or `Hidden`, then call `tree.setScroll(id, x, y)` with used offsets. Overflow clipping follows padding edges. `Overflow.Clip` alone clips without establishing a scroll container. Use `tree.visibleBounds(id)` to intersect a border box with the viewport and clipping ancestors along the containing block chain. Scroll extent computation, automatic clamping and root sticky positioning remain open.

Scrollbar metrics come from the host. Supply CSS pixel thicknesses and
placement through `ScrollbarHost.normal` and `ScrollbarHost.thin`. For a new
layout, start with zeroed `Scrollbars` per box and the specified styles.
Pass the original content allocation and observed overflow on each axis to
`bars.resolve(&host, &style, width, height, overflowX, overflowY)`. A true
return means that gutters changed. Apply `bars.reserve(&style)` using the
original style, recompute and check overflow again. A gutter on one axis can
trigger scrolling on the other. Overlay scrollbars only set visibility flags.
The CSS bridge supports `scrollbar-width` and `scrollbar-gutter`. The
[native harness](harness/output.vel) demonstrates the full update cycle.

Block boxes align in-flow children as a group with `alignContent`. Center and end alignment on overflow default to safe alignment for regular blocks and unsafe alignment in scroll containers. Override this with `alignContentSafety` set to `OverflowAlignment.Safe` or `Unsafe`. The CSS adapter accepts `overflow`, `overflow-x`, `overflow-y` and `safe` or `unsafe` alignment prefixes. Scrollable flex items use a zero automatic minimum in the main axis.

## Text and CSS

A measured leaf accepts a `Measurement` containing min-content width, max-content width, height and first baseline in pixels. To reflow text at its final width, supply a `TextRun` through `tree.setText(id, descriptor)` and pass the associated `TextToken` slice to `tree.computeWithText(width, height, tokens)`. Descriptors use zero-based token offsets and counts. Use `computeWithContent(width, height, tracks, tokens)` when both inputs are present. External slices may change in place, so these calls invalidate cached results when a slice is nonempty.

[The integration example](../integration/tests.vel) parses declarations with `css.box.style`, shapes a real font with `fonts.shape`, converts glyph clusters with `layout.shaping.tokens` and verifies two viewport widths using the same advances. A renderer can call `nextLine` on a run's token slice, using the returned half-open token range and continuing at `line.next`. Tokens preserve source byte offsets. The line fitter collapses spaces and supports explicit soft and hard breaks, unwrapped text, emergency wrapping and anywhere wrapping. The optional font adapter treats ASCII hyphens as soft opportunities and can preserve line feeds. Multiple glyphs with the same byte cluster stay together.

## Scope

This port uses one rectangle per source box and an append-only tree. It omits generated boxes, full inline formatting and bidi, vertical writing modes, floats, tables, multicolumn layout, fragmentation and subgrid. The [CSS adapter](../css/README.md#grid-track-storage) resolves named lines and areas for fixed templates. A bare missing grid line name resolves against implicit lines. Collapsing through nested chains of empty blocks is incomplete. Intrinsic contributions of nested auto-sized containers, text inside complex nested tracks, spanning track growth, baseline alignment and static positions of absolute boxes are simplified. Full CSS conformance and parity with all upstream fixtures remain open.

## Verification and benchmarks

Run from the repository root with Vel on PATH.

```sh
vel task check layout both
vel task check integration both
vel task bench layout both
```

[tests.vel](tests.vel) identifies the upstream specification fixtures used for expected geometry. It also checks cache invalidation, bounds, overflow handling, text breaks and reflow. The benchmark adapts the upstream `bench/first-layout` grids and nested documents to fixed measurements. It times only compute, excludes construction and edits, discards one warmup, then reports median nanoseconds across nine fresh trees. Each sample checks expected geometry. The grid case has 2,000 four-column tables with three rows each and times a second compute after editing one cell. The flex case has 100 alternating row and column chains of depth 32. The measured leaves and simpler document wrappers make these useful Vel workloads, with no direct performance comparison to the full Silk engine.

## Differential tests

The [native JSON harness and task runner](harness/README.md) replay schema-v4
requests against upstream fixtures and live Chromium and compare retained edits
to fresh layouts. `Tree.reset` starts a new topology in the same storage.
`Tree.copyInto` copies nodes and computed caches to a second tree of sufficient
capacity. `Tree.invalidateAll` marks every node for a cold layout.


## Scrolling and containment

`setScrollExtent(id, width, height)` supplies the scrollable size for a sticky
child whose own parent is the scroll container. Apply it with the used scroll
offsets whenever content size changes. `gridExtent(id)` reports aligned
in-flow track bounds in content coordinates for scrollable grids. This
includes empty tracks. The [fixture harness](harness/README.md) uses this
information to clamp scroll requests before reporting geometry.

`Style.containStrict` prevents descendants from contributing intrinsic size
to their container, clips overflowing content and establishes a containing
block for positioned descendants. SilkUI can relayout a contained subtree
on its own when no stacking, topology, track or viewport change invalidates
the enclosing tree.


## Baselines

Use `tree.setMeasurementWithLastBaseline(id, measurement, last)` for
measured content with a distinct last baseline. `setMeasurement` defaults
to the first baseline. After computing, `tree.baselineOffsets(id)` returns
the exported first and last offsets, if available. Horizontal grids use
the start and end tracks of each span for baseline sharing. Items without
external metrics can synthesize baselines from their box edges.

# Layout

A Silk port of the core algorithms from [the original Silk css-layout](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/layout), under its [MIT license](LICENSE). The engine computes horizontal CSS box geometry in caller-owned memory. A single import provides the tree, computed styles, measurements and line fitting. Font shaping and CSS parsing are optional.

## Start with a row

The upstream sidebar example uses a 300 px flex row with a fixed 100 px sidebar and a growing main area.

```silk
import layout { Node, Tree, Style, Display, Dimension, NO_NODE }

fn main() -> i32 {
  var nodes: [3]Node = {}
  var row = Style.sized(300, 200)
  row.display = Display.Flex
  var t = Tree.make(nodes[..], row)

  var side = Style.make()
  side.width = Dimension.px(100)
  if (t.append(0, side) == NO_NODE) return 1

  var mainArea = Style.make()
  mainArea.flexGrow = 1
  var content = t.append(0, mainArea)
  if (content == NO_NODE || !t.compute(800, 600)) return 2
  var box = t.sourceBounds(content)
  if (box.x != 100 || box.width != 200 || box.height != 200) return 3
  return 0
}
```

The root is node zero. Append children to any existing parent. IDs remain stable until you rebuild the tree. `append` returns `NO_NODE` for invalid parents, exhausted storage, text parents and nesting past 256 levels. For larger documents, use an arena as shown in [bench.silk](bench.silk). Nodes hold styles, measurements, scratch space and cached layout.

Use `Style.make()` for defaults, including content-box sizing, zero margins and a flex shrink factor of one. Use `Dimension.px(12)`, `Dimension.percent(0.5)`, `Dimension.calc(-8, 0.5)` or `Dimension.automatic()`. The calc example represents 50% minus 8 px. Supply finite numeric inputs and nonnegative gaps. [style.silk](style.silk) lists all fields.

Check the boolean result of each compute before reading geometry. `sourceBounds(id)` returns the border box in viewport coordinates and `contentBounds(id)` subtracts padding and border. Hidden nodes and invalid IDs return zero rectangles. Updates via `setStyle`, `setMeasurement` and `setText` invalidate ancestors. `tree.stats.laidOut` and `tree.stats.reused` count box layout calls and constraint cache hits. Reuse of a single parent skips its subtree. Positions are stored relative to their containing box so a reused subtree can move.

## Supported layout

- Block boxes support automatic widths and heights, min/max bounds, padding, borders, percentages, adjoining margin collapse across siblings, empty boxes and parent edges, horizontal auto margins and aspect ratios. Atomic inline blocks, flex and grid boxes wrap at box boundaries and align their baselines. Set `verticalAlign` to `Top` or `Bottom` for edge alignment, or set `baselineShift` in CSS pixels. Relative, absolute, fixed and sticky positioning support physical insets.
- Flexbox supports row and column directions, RTL, order, reversal, multiline wrapping, gaps, automatic minimums, auto margins, first and last baseline groups and alignment. The flexible length algorithm repeatedly freezes clamped items and redistributes remaining space with scaled shrink weights and fractional factors.
- Grid supports row and column flow, dense or sparse packing, explicit placement, spans, gaps, fixed, percent, auto, fractional and pixel-minimum flexible tracks. Fixed templates support up to 1,024 rows and 64 columns. Row flow can place spans, explicit items and dense or sparse automatic items across up to 2,048 rows including implicit rows. Column flow can append implicit columns up to a total of 2,048. Inherited tracks, explicit columns, inline baseline groups and collapsed row tracks retain a 64-track limit. Use `Track.maxContentRange(minimum)` for a pixel minimum with a max-content growth limit. Invalid spans, out-of-range templates and overflow of the occupancy map make the compute fail.

For Grid Lanes, set `style.display = Display.Grid`, `style.gridLanes = true`
and supply a column or row template. Set `itemTolerance` in CSS pixels.
Automatic placement chooses a lane within that distance of the shortest
available one, starting at the cursor. Each item advances all the lanes
it spans. Placement supports up to 64 lanes, explicit starts and spans,
order, RTL, gaps and content alignment. Complex intrinsic contributions
and automatic repetition with empty collapsed lanes are simplified.

For four equal grid columns set `style.columns = Template.repeat(4, Track.minmax(0, 1))`. For heterogeneous tracks use `Template.range(start, count)` and pass a shared track slice to `tree.computeWithTracks(width, height, tracks)`. Set `style.rows.implicit` or `style.columns.implicit` to change automatic track sizing. A child uses one-based `gridColumn` and `gridRow` starts, with zero selecting auto placement. Both spans default to one.

## Subgrids

For a nested grid, set `subgridColumns`, `subgridRows` or both on its
style. A subgrid inherits the tracks covered by its placement in the parent
and the gaps between them. The local template controls the other axis.
A grid without a grid parent falls back to implicit tracks. To set a
different gap, enable `overrideColumnGap` or `overrideRowGap` and supply the
corresponding size. Interior lines retain their original midpoints.

Nested subgrids pass descendant contributions to automatic parent tracks,
including edge margins, borders, padding and changes in gap size. Track
buffers remain local to layout. The ordinary 64-track limit applies on
each inherited axis. Automatic placement that would create additional
tracks on an inherited axis is currently rejected.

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
[native harness](harness/output.silk) demonstrates the full update cycle.

Block boxes align in-flow children as a group with `alignContent`. Center and end alignment on overflow default to safe alignment for regular blocks and unsafe alignment in scroll containers. Override this with `alignContentSafety` set to `OverflowAlignment.Safe` or `Unsafe`. The CSS adapter accepts `overflow`, `overflow-x`, `overflow-y` and `safe` or `unsafe` alignment prefixes. Scrollable flex items use a zero automatic minimum in the main axis.

## Writing modes

For a tree with one writing mode, use `WritingAxes.make(WritingMode.VerticalRl)`
or parse the CSS `writing-mode` with `WritingAxes.parse`. Both vertical and
sideways modes are available. Convert each physical style with `axes.logical`.
The engine lays out inline distances on x and block distances on y.
Column and row tracks already use these logical axes.

For a vertical tree, call `axes.root(&logicalRoot, viewportWidth)` to resolve
root edge percentages against the horizontal viewport. Use
`tree.compute(viewportHeight, viewportWidth)` and convert results with
`axes.physical(tree.sourceBounds(0), tree.sourceBounds(id))`.
`logicalScroll`, `physicalScroll`, `metrics` and `gutters` handle the same
axis conversion for host scrolling. [The harness](harness/state.silk) shows
the conversions for retained updates, measurement and grid placement.
For a subgrid with two inherited axes, `WritingAxes.subgridPosition`
maps definite child cells from a different writing mode into parent
coordinates.

For a child with perpendicular axes, set `Style.orthogonal` to
`OrthogonalFlow.Forward` or `OrthogonalFlow.Reverse` to choose the block
progression. A vertical-rl child in a horizontal parent uses `Reverse`.
Sizes and offsets stay in parent coordinates. The automatic inline limit
uses the containing block and the nearest scrollport, with the viewport
as the fallback. The engine wraps fixed-size inline blocks, stacks block
children across the parent line and handles a single flex line. Use
`baselineShift` to supply a synthetic baseline offset for an orthogonal
item in a column flexbox. See `orthogonalInline` in [tests.silk](tests.silk).
General mixed writing modes and vertical text shaping remain unsupported.

## Text and CSS

For an image leaf, start with `var size = NaturalSize.unknown()` and set
`size.width` or `size.height` to `.Some(pixels)` when available. Missing
dimensions use `.None`, which is distinct from a known zero. The optional
`size.aspectRatio` gives width divided by height. Call
`tree.setNaturalSize(id, size)` to retain these values across style updates.
If there is no size or ratio, the default object size is 300 × 150 CSS
pixels. A natural ratio applies to the content box. An authored ratio follows
`boxSizing`, and `aspectRatioAuto` prefers an available natural ratio.
The CSS bridge accepts `aspect-ratio: auto 3 / 2` for a 3:2 fallback.

A measured leaf accepts a `Measurement` containing min-content width, max-content width, height and first baseline in pixels. To reflow text at its final width, supply a `TextRun` through `tree.setText(id, descriptor)` and pass the associated `TextToken` slice to `tree.computeWithText(width, height, tokens)`. Descriptors use zero-based token offsets and counts. Use `computeWithContent(width, height, tracks, tokens)` when both inputs are present. External slices may change in place, so these calls invalidate cached results when a slice is nonempty.

[The integration example](../integration/tests.silk) parses declarations with `css.box.style`, shapes a real font with `fonts.shape`, converts glyph clusters with `layout.shaping.tokens` and verifies two viewport widths using the same advances. A renderer can call `nextLine` on a run's token slice, using the returned half-open token range and continuing at `line.next`. Tokens preserve source byte offsets. The line fitter collapses spaces and supports explicit soft and hard breaks, unwrapped text, emergency wrapping and anywhere wrapping. The optional font adapter treats ASCII hyphens as soft opportunities and can preserve line feeds. Multiple glyphs with the same byte cluster stay together.

For adjacent text sources, use [InlineProfile](profile.silk). Supply one
`InlineUnit` per cluster with its shaped `advance`, `source` and `kind`.
Set `lineHeight`, `baseline`, `spaceWidth` and `tabWidth` in pixels.
A positive advance on a space overrides the default `spaceWidth`. A
`ClosingEdge` unit after preserved spaces keeps the decoration on the
same line. Within an RTL override, mark units in an LTR embedding with
`embedded` to retain their logical order. An atomic box separates runs,
while a positioned anchor consumes no inline space.
`profile.measure(units)` normalizes whitespace across source boundaries
and returns intrinsic widths and the unwrapped height. Call
`profile.layout(units, width)` to get the wrapped height. Units marked
`fragment` contain the resulting source rectangles in line-local flow
coordinates. Resize by repeating `layout` on the same storage. Measure
again after changing input units, metrics or whitespace policy.

To fit one line at a time, call
`profile.fit(units, start, first, forced, width, origin, containing)`.
The last three arguments give the available width, offset within the line
and containing width for percentage indentation. The returned `InlineFit`
contains a half-open unit range, the line height and whether the line
ends with a hard break. Fitting leaves source fragments untouched.
Commit the fit with `profile.place(units, fit, x, y, last)`, or retry at
a different width. For the next fit, pass `fit.end` as the start,
`false` for the paragraph start and `fit.forced` for the hard-break flag.
See [line_pages.silk](harness/line_pages.silk) for a paginated example.

Profiles support hanging and per-line indentation, explicit breaks,
preserved spaces, tabs, alignment and inter-word or inter-character
justification. A fixed-size `Atomic` unit uses its supplied height as
its baseline. With `profile.layoutAround(units, width, exclusion)` a
rectangular `Exclusion` can divide a line into two fragments, restrict
wrapping to one side, or move the line below the rectangle. Its bounds
are relative to the text run. `profile.layoutShaped` projects opaque
image rows into each line and applies a circular shape margin within the
float box. Pass one `ShapeRow` per row with normalized left and right
edges. Inverted edges describe transparent rows.
Use `ellipse`, `polygon` and `rounded` to project basic outlines onto
a horizontal interval. `profile.layoutBetween` supports opposing floats. An `Anchor` unit records a hypothetical position without taking inline
space. Its `anchorOffset` shifts the recorded rectangle from the insertion
point. The RTL option handles reversed placement, override and
Latin or numeric fields. General Unicode bidi resolution and font shaping
remain the host's responsibility. See [profile_tests.silk](profile_tests.silk)
for measured clusters and [the harness](harness/state.silk) for integrating
mixed runs with tree measurement and invalidation.

## Fragmentation

[Frames and FrameCursor](fragmentation.silk) project a continuous block flow
onto sequential pages, columns or regions. Supply logical frame sizes, physical
origins and writing axes. A repeating final frame uses `stepX` and `stepY`
to find subsequent origins. To represent nested pages, columns and regions,
set `kind` to the innermost context. Supply a row of `depth`
`FrameAncestor` entries per frame, outermost first. Each entry carries
its context kind, instance index and bounds. The index stays constant
across inner frames belonging to the same outer instance. Set `firstLeft`
for page sequences beginning on the left. Cloned decoration reserves `beforeInset` and
`afterInset` on each frame.

Start with `FrameCursor.start()`. Call `begin` for each item, then `slice`
with the consumed block extent, initially zero, until the item's extent is
covered. A zero-height item gets one fragment. Each fragment records the
frame index, local logical rectangle and projected bounds. For independently
positioned flex items, `seek` skips full frames preceding the item.

A forced `before` or `after` break can select a `BreakTarget` in
`beforeTarget` or `afterTarget`. `Current` advances one frame and `All`
advances the outermost context. A typed break uses the nearest matching
context. `avoidTarget` lets a block span columns while avoiding a page
break. `Frames.context` retrieves the containing page for fixed boxes.
For a wrapping flex root, compute the first frame normally and use
`Tree.computeFrame` with unchanged items to keep the same line assignments
when the inline size varies. The next ordinary layout resolves line breaks
again.

For grids, query `Tree.gridCell` after computing layout. Record break
preferences at shared row boundaries in a `FragmentRow` array, then call
`partitionRows` with resolved heights, row gap, frames and caller-owned
`FrameBand` storage. Each band describes the continuous extent on one
frame, excluding gaps at page breaks. Forced breaks take priority over
avoidance. The return value is the number of bands written, or zero for
empty input, insufficient space or a row larger than its frame. See
[fragmentation_tests.silk](fragmentation_tests.silk) for examples.

## Scope

This port uses one rectangle per source box and an append-only tree. It omits generated boxes, full inline formatting and bidi, arbitrary orthogonal formatting contexts, general float layout, tables, balanced multicolumn layout and complete fragmentation of nested flows. The profile and fragmentation APIs use separate storage for inline runs and fragmented geometry. The [CSS adapter](../css/README.md#grid-track-storage) resolves named lines and areas for fixed templates. A bare missing grid line name resolves against implicit lines. Collapsing through nested chains of empty blocks is incomplete. Intrinsic contributions of nested auto-sized containers, text inside complex nested tracks, spanning track growth, baseline alignment and static positions of absolute boxes are simplified. The [native adapter](harness/README.md#coverage) matches all upstream spec fixtures. Full CSS conformance and some Chromium differences remain open.

## Verification and benchmarks

Run from the repository root with Silk on PATH.

```sh
silk task check layout both
silk task check integration both
silk task bench layout both
```

[tests.silk](tests.silk) identifies the upstream specification fixtures used for expected geometry. It also checks cache invalidation, bounds, overflow handling, text breaks and reflow. The benchmark adapts the upstream `bench/first-layout` grids and nested documents to fixed measurements. It times only compute, excludes construction and edits, discards one warmup, then reports median nanoseconds across nine fresh trees. Each sample checks expected geometry. The grid case has 2,000 four-column tables with three rows each and times a second compute after editing one cell. The flex case has 100 alternating row and column chains of depth 32. The measured leaves and simpler document wrappers make these useful Silk workloads, with no direct performance comparison to the full original Silk engine.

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

To select the baseline used by an atomic inline, set `baselineSource`
to `.First` or `.Last`. The CSS adapter maps `baseline-source` to this
field. `.Auto` uses the bottom edge for scrollable inline blocks and
the last in-flow baseline for ordinary inline blocks. Explicit selection
keeps the requested baseline independent of scrolling.

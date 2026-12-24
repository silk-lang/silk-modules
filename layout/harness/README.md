# CSS layout harness and task runner

This package ports the element geometry, update and benchmark paths of
[css-layout-test-harness and css-tasks](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css).
It uses the same CSS cascade, box adapter and layout tree as other Silk clients.
The CLI is a standalone native executable. Node orchestrates differential tests
and generates workloads outside the measured process.

From this directory, with Silk on PATH, run

```sh
silk build --target css-layout-test-harness --backend=llvm -O3 --cfg allocChecks
node check.mjs smoke
node check.mjs fuzz-updates --first 1 --seeds 30 --keep copy
node check.mjs bench --iterations 20 --json cold.json
node check.mjs bench-updates --small --iterations 20 --keep in-place
node check.mjs bench-updates --comparison --iterations 40
node check.mjs bench-scenes --only article --iterations 40
node check.mjs scene-updates --keep copy
node check.mjs bench --iterations 20 --baseline cold.json --max-regression 5
```

The direct backend works too. Override the executable with `--cli PATH`.
The original JSON fixtures are read from a sibling modules checkout by default.
Pass `--fixtures PATH` to point at another directory containing `spec` and
`chrome`. Select a filename substring with `--only`.

```sh
node check.mjs fixture-updates --json updates.json
node check.mjs spec --only block-box
node check.mjs chrome-diff --only block-box
node check.mjs spec --json spec.json
node check.mjs chrome-diff --json browser.json
node check.mjs chrome-diff --upstream-font --json upstream-browser.json
node check.mjs chrome-diff --upstream-font --chromium-grid --json compatibility.json
```

`node check.mjs original-diff` runs every spec and browser input through this CLI
and through the original Silk harness and compares the complete output:
sources, boxes, fragments, texts and viewport overflow, at the same 0.02 px
tolerance. Build the original with `$ORIGINAL_SILK build --package css-layout-test-harness`
in `modules/lib/css`, or pass `--original PATH`. The run prints how many fixtures
match per section and the most frequent differing fields. `--json FILE` keeps
the per-fixture list and `--strict` fails on any difference. At modules
`f87d615` the two agree on 2 of 1,027 source lists, 879 text lists and no box
or fragment tree, because this engine reports source geometry and does not
build the original Silk's box and fragment trees.

`--engine css_layout` runs the same commands against the harness of the
faithful port instead, `css_layout/harness` (a file-by-file translation of
the original Silk harness over `css_layout`); `--cli PATH` still overrides the
executable. Build it in `css_layout/harness` with
`silk build --target css-layout-harness --backend=llvm -O2`, then

```sh
node check.mjs original-diff --engine css_layout --original PATH --json port.json
```

There all 1,027 fixtures agree on every section; the output is also
byte-identical to the original Silk harness's. The default engine stays this
rewrite's harness.

Browser comparison requires Playwright and Chromium. Use `--chrome PATH` to
choose the binary. The runner compares parent-relative x, y, width, height,
content width and content height to the live DOM. For classic scrollbar
inputs the runner enables browser scrollbars and independently measures the
browser's default and thin thicknesses. Grid Lanes cases use a separate
Chromium instance with `--enable-experimental-web-platform-features`.
Browsers without support for the display value skip those cases.

Plain `chrome-diff` retains the browser's ambient font and normal line height.
The optional `--upstream-font` mode follows
`modules/lib/css/modules/layout/browser/observe-dom.js` by setting the
body's font size and line height to zero. For Grid Lanes it supplies one
em of the selected font as the tie threshold to both engines. That is
zero when the document has no font key. Explicit lane thresholds are
preserved. Both modes compare the same geometry with the same precision.
Spec tests use the host metrics in
the fixture. The spec runner checks the
expected fields, including nested arrays. Both use a tolerance of 0.02 CSS px.
An unexpected CLI crash, a mismatch or zero matches fails the run. With
`--strict`, unsupported requests also fail. The full browser run still
reports differences. The JSON files preserve names and first differing fields.

## Native protocol

Send one JSON request on stdin. Stdout holds schema version 4 geometry.
Benchmark requests also write one JSON record to stderr with nanoseconds for
each compute and integer mean work counters. `--stats-only` skips geometry
serialization. Exit 2 indicates unsupported or invalid input.

```json
{
  "viewport": {"width": 800, "height": 600},
  "nodes": [
    {"parent": null, "style": {"display": "flex", "width": 300}},
    {"parent": 0, "style": {"width": 80, "height": 20}},
    {"parent": 0, "style": {"flexGrow": 1}}
  ],
  "updates": {
    "iterations": 20, "retain": "in-place",
    "cycle": [
      {"set": [{"node": 1, "style": {"width": 120, "height": 20}}]},
      {"set": [{"node": 1, "style": {"width": 80, "height": 20}}]}
    ]
  }
}
```

Nodes use stable zero-based source IDs. Parents must precede their children.
A `display: contents` node retains its source ID and promotes its child boxes
to the nearest ancestor box. Switching to or from `contents` rebuilds those
links. A `display: none` subtree generates no boxes. Flex and grid items use block
outer display and ignore floats and clearance. A grid item with
`visibility: collapse` still occupies its grid cell.
The root `writingMode` can be `horizontal-tb`, `vertical-rl`, `vertical-lr`,
`sideways-rl` or `sideways-lr`. A tree uses the same mode throughout.
Input sizes, scroll offsets, gutters and output geometry use physical axes.
Supported inputs include block, flex and grid boxes, dimensions in px or
`{"length": 5, "percent": 0.25}`, grid tracks, fixed intrinsic measurements,
natural dimensions and used scroll offsets. Grid templates accept bracketed
line names as `{"names":["a","b"]}` and rectangular `gridTemplateAreas` as
arrays of rows of names or dots. A named reference can be a bare name,
`{"line":-2,"name":"a"}` or `{"span":2,"name":"b"}`. The optional top-level `scrollbars`
object supplies `auto` and `thin` metrics with numeric `horizontal` and
`vertical` thicknesses and optional `overlay`, `horizontalOnTop` and
`verticalOnLeft` flags. The adapter resolves gutter feedback after layout.
A `fragmentation` object supplies a `kind` of `column`, `page` or `region`
and a `frames` array of rectangles. An optional `repeatStep` contains x and
y offsets for additional frames. For nested contexts, add `contexts` as
an array of outer kinds and `ancestors` as one row per frame with
`{index,x,y,width,height}` entries in outermost-first order. `firstPage`
can set the initial page side to `left` or `right`.

Block and flex flows support sequential slicing, continuation margins
and some forced and avoided breaks. Edge breaks on nested flex items
propagate to their container. An internal forced break can expand one
flex item while parallel siblings continue independently. Overflowing
children can add empty ancestor fragments in later frames. Fixed-width
block floats continue independently across frames. Their source break
requests apply in normal flow. A following formatting context fits into
the available inline interval or moves below the float. A measured leaf
without line breaks moves intact and may exceed a fresh frame's height.
Fixed boxes repeat on pages, including blank pages, with dimensions and scrollbars resolved against
each page. In a column or region flow with no enclosing page, fixed boxes
use the viewport once. Absolute boxes can span multiple frames and retain
their block extent across varying inline sizes. A grid root supports up to 64 explicit
fixed-height rows, suppression of gutters at frame boundaries, breaks
shared across each row and absolute items spanning frames. At different
inline sizes the grid can resolve fractional columns again while preserving
auto-repeat placement. The output reports source rectangles and linked box
fragments. If a vertical grid and its enclosing pages have opposite block
directions, row placement and edge breaks follow the enclosing flow.

Paginated paragraphs fit lines to each frame and check widow and orphan
counts before committing positions. Inline floats can split the paragraph
at a source break while their remaining height continues independently.
Inline containers, atomic children and absolute anchors have separate
source rectangles. The adapter supports fixed-width positioned paragraphs
and simple block interruptions. Arbitrarily nested positioned content
and oversized grid rows remain unsupported.

Update steps can replace the viewport, change a whole style, scroll offset
or text value via `set`, and apply structural `ops`
named `insert`, `move`, `remove` and `destroy`. Structural edits repack the
reachable tree. A detached subtree retains its IDs until destroyed.
Use `{"set":[{"node":4,"text":"updated paragraph"}]}` to replace a
text source. This rebuilds the affected document's line profiles before
the next measurement. A text edit must reference a live text source.

In-place updates keep layout caches. Copy mode snapshots computed nodes and
their caches into separate storage before each compute. Fresh mode rebuilds
the layout before each compute. Replace `updates` with
`"benchmark": {"iterations": 20}` for cold runs. Parsing and applying edits
are outside the sample. Copying is timed in copy mode. Layout work counters
represent node visits and reused subtrees. There is no separate probe,
callback or patch engine, so those counters are zero.

The runner includes all 15 first-layout workloads. Use `--only grid-` to
select the six grid workloads covering fixed, fractional and intrinsic
columns, nested grids, auto-placement and a named-area shell. Update
benchmarks exercise no change, style replacement, hide/show and viewport
resize on those same trees. The `--small` flag skips the grid suite and
the largest original workloads. Add `--comparison` to `bench-updates` to
apply the upstream leaf and container padding edits and viewport sequence.

`bench-scenes` runs the 23 upstream text update scenarios for cards, article,
rows and grid. Use `--small` for smaller documents or `--only grid/text-grow`
for one edit. The `scene-updates` check compares the first and final steps
of every sequence to a cold run built independently from the fully edited
source document. It checks 42 snapshots for each retention mode.

Compiler provisioning, PGO, spec harvesting, browser transport cache and
CI generation are outside this runner.

## Coverage

The native adapter accepts all 1,027 upstream spec and browser inputs.
Every input restores the same geometry after a hide, viewport change,
restore and resize cycle. All 710 spec cases match, including the 202
inputs containing a fragmentation descriptor.

Chromium matches 303 of 317 fixtures with the original browser defaults.
Thirteen differences involve non-atomic inline geometry with the ambient
browser font. The optional upstream font mode matches 316 of 317. Both
modes run every fixture and report the same grid difference. With both
`--upstream-font` and `--chromium-grid`, all 317 fixtures match Chromium 151.

The input for `grid-absolute-static-fixed-content` appears in both suites.
The grid has relative positioning and its fixed child uses the viewport
as its containing block. [CSS Position 3 §3.5.3](https://drafts.csswg.org/css-position-3/#static-position-rect)
therefore assigns the grid content box to the static-position rectangle.
The spec fixture expects (120, 95), which is the engine default.
Chromium 151 uses the specified grid area for static alignment in this
case, placing the child at (100, 100). A static grid parent produces the
content-box result in both engines.

Call `Tree.setChromiumGrid(true)` or pass `--chromium-grid` to the native
CLI to use Chromium's alignment of fixed children of positioned grids.
This only changes automatic inset placement. Explicit percentages still
resolve against the actual containing block. The independent Chromium
comparison and all fixture expectations stay unchanged by default.

Browser runs
represent fixed, unbreakable measurements with atomic inline boxes.
Zero-width markers set first and last baselines independently. A measured
zero-height source still generates a line box unless `hasLineBoxes` is false.
Image comparisons decode inline SVG images with the supplied dimensions and
viewBox. For explicit font keys, both browser modes load the diagnostic TrueType
glyphs generated by Silk. The observer checks horizontal alphabetic
baselines and half-em advances with an independent sample before reading
text rectangles with a DOM Range. The mixed-flow fixture now uses the
authored ascents of 8 and 4 in Chromium and Silk. The CLI accepts
`--fixture-font` with a JSON family and seven signed design metrics at
15,360 units per em and outputs raw font bytes. The smoke check compares
SHA-256 digests with the original Silk for all three profiles used in browser fixtures.
The Node adapter uses the canonical decimals of parsed JS numbers.
Exact source decimal spelling and nonalphabetic alignment remain untested.

A source with `text` uses the ancestor's one-based `fontKey` in `fonts`.
Adjacent text sources share a measured line layout across inline element
boundaries. Nested inline descendants retain separate source rectangles
for each line and directional embedding. Cloned and sliced decorations
contribute to line fitting. Anonymous flex items can contain text, and
a left float can constrain a following formatting context. The adapter accepts
ASCII and directional marks, tabs, line breaks, text indentation, alignment
and justification. Fixed inline-block leaves can participate in a text run.
A left float between paragraphs can exclude its border and right margin
from subsequent lines. The adapter can wrap text around one absolutely positioned rectangle
using `wrapFlow` and isolate a subtree via `wrapThrough: none`.
It resolves the exclusion position once against the unwrapped tree.
The adapter matches all 25 upstream subgrid cases. A template can be the
string `"subgrid"` or an object with a `subgrid` array of line-name groups
and repetitions. Within subgrids, orthogonal mapping requires definite
placement on two inherited axes. Perpendicular blocks can lay out fixed-size
atomic children and resolve percentages against a definite grid row. Simple
flex lines support orthogonal baseline groups and reversed directions.
Opposing vertical writing modes can share a baseline using the supplied
alphabetic and central font metrics. A collapsed, fixed-height flex item
can retain its cross-size strut on a wrapped row. A numeric `lineHeight`
multiplies font size and a `{length}` value specifies pixels. Inline
alignment can use the host's alphabetic, central, x-height, superscript
and subscript metrics. Upright text uses left-to-right inline direction
in vertical writing modes. A sideways context retains the specified
direction and applies its own inline-axis reversal.

A leading, fixed-size left float can also constrain measured leaves or
replaced elements. Unbreakable lines that exceed the available interval
move below the float. Equal-height wrapped measurements can use both
the narrower interval and the full width below. Stretched replaced boxes
fill the remaining inline size.

A text run accepts one fixed float on each side. Its outline can be a
rectangle, circle, ellipse, polygon, uniformly rounded box or inset, or
an image with opaque row spans. The adapter approximates continuous
outlines at one row per CSS pixel and supports nonnegative shape margins.
Non-atomic inline boxes support atomic children, empty edge ownership,
cloned and sliced decoration, nested relative offsets, and block
interruptions. Consecutive blocks share a continuation and collapse
adjoining margins. The first and last inline edges supply the containing
block for positioned children.
Simple inline containers support positioned inline anchors, explicit
insets and safe static alignment for fixed-size leaves.
The source `rects` array reports separate line fragments. The box and
fragment arrays still describe the generated container, without individually
shaped text records. Nested inline splitting, general bidi handling,
advanced fragmentation and mixed writing modes are incomplete. Natural and
measured content have simplified sizing. Baselines, scrollable overflow,
absolute placement, margin collapse and intrinsic sizing remain incomplete.
The CLI inherits the layout engine's bounds on depth and grid tracks.

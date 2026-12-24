# CSS for Silk

This port follows the original Silk's [css-properties](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/properties) and [css-style](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/style). The [MIT license](LICENSE) from css-properties is included. The parser borrows the source text and stores matched declarations in a caller-supplied array. There is no heap allocation in the library.

## Style an element

Compile with the checkout as the import root. The optional `css.box` bridge produces a [layout](../layout/) style. Code that only needs the stylesheet engine can import `css` on its own.

```silk
import css { Entry, Cascade, Element, Media, Origin, Priority, parseColor }
import css.box

fn main() -> i32 {
  var path: [2]Element = {
    { .tag = "main" },
    { .tag = "article", .id = "guide", .classes = "card" },
  }
  var sheet: str = "main > .card { width:100%; padding:1rem; color:#123; }"
               "@media (width >= 48em) { #guide { width:calc(50% - 1rem) } }"
  var env = Media.headless(960, 600)
  var entries: [16]Entry = {}
  var c = Cascade.make(&mut entries)
  if (!c.mediaSheet(sheet, path, Priority.make(Origin.Author), &env)) return 1
  if (!c.inlineStyle("color: rebeccapurple")) return 2
  var card = box.style(&c, &env.initial)
  if (card.width.resolve(960, 0) != 464 || card.padding.left.pixels != 16) return 3
  return match parseColor(c.get("color")) {
    .Some(rgba) => rgba == 0x663399ff ? 0 : 4,
    .None => 5,
  }
}
```

Supply ancestors in root-to-subject order. Keep the input strings alive while the cascade or any of its returned slices are in use. Each matched declaration uses one `Entry` even if it loses the cascade. A failed `block`, `sheet`, `mediaSheet`, `layeredSheet` or `inlineStyle` call rolls back the new entries. Increase capacity or reduce the input before retrying. Use `clear()` to reuse the storage for a new subject or environment.

## Match a group of elements

Pass a complete element-only sibling slice, including the subject, and its zero-based index for sibling combinators and positional selectors. Leave these fields empty for selectors that only use the ancestor path. For `:has()`, supply the `children` of each node the selector needs to visit. Children can be built from the leaves up without parent links. Each visited child gets its sibling group and index from that traversal.

```silk
import css

fn main() -> i32 {
  var attrs: [1]css.Attribute = { { "data-kind", "Guide" } }
  var links: [2]css.Element = {
    { .tag = "a", .classes = "intro" },
    { .tag = "a", .attributes = attrs, .language = "en-GB" },
  }
  var path: [2]css.Element = { { .tag = "nav", .children = links }, links[1] }
  path[1].siblings = links
  path[1].index = 1
  match css.matches("nav:has(.intro) > .intro + a[data-kind=guide i]:lang(en):last-child", path) {
    .Some(_) => {},
    .None => { return 1 },
  }
  return 0
}
```

Attribute names match ASCII-insensitively. Values are case-sensitive unless the selector supplies `i`. All six comparison operators, presence, quoted values and the `s` flag are supported. The matcher also exposes nonempty `id` and `classes` as attributes unless overridden in `attributes`. Set `language` to the effective language, including any inherited value. Supply host state such as `hover`, `empty` or `focus` as space-separated names in `states`.

## Layers and variables

Use `css.Layers.make(&mut storage)` with an array of `css.Layer`. Call `c.layeredSheet(sheet, path, priority, &env, &mut layers)` for each sheet in order, starting with `Priority.make(origin)`. Use a separate registry per origin and call `layers.truncate(0)` when starting a new subject. The registry borrows layer names from the sheets. Nested, dotted and anonymous layers follow first appearance, with parents after their children for normal declarations and the order reversed for important declarations. A failed operation restores both the registry and the matched declarations. There can be 255 siblings per layer and one level per byte of `usize`.

For embedded substitutions such as `width:calc(100% - var(--gap))`, use `c.resolve("width", &mut scratch)` with a byte array large enough for the entire expanded declaration. It checks dependency cycles, including references in unused fallbacks, expands before splitting shorthands and keeps quoted text unchanged. A successful result can borrow the scratch buffer until its next use. Missing properties, invalid substitutions, exhausted work limits and short buffers return `.None`. A failed call can change scratch bytes. Use `get` for direct borrowed values or whole-value substitutions where no concatenation is needed.

## Port coverage

| API | Behavior |
|---|---|
| `Rules.parse`, `Declarations.parse` | Iterate with `next()`. Quoted strings, comments and balanced groups protect inner delimiters. Invalid declarations are skipped. |
| `matches` | Highest matching specificity for type, universal, ID, class, attributes, child, descendant, adjacent and subsequent siblings, lists, `:root`, `:is()`, `:not()`, `:where()`, `:lang()`, `:has()`, first/last/only and An+B child and type selectors. Child ordinals accept an `of` filter. |
| `Cascade.sheet`, `block`, `inlineStyle` | Source order, origin, importance, scope depth, inline priority, host-assigned layer order or `layeredSheet` for `@layer`, specificity, `revert` and `revert-layer`. Use `Priority.make` to default to unlayered declarations. |
| `Cascade.mediaSheet`, `matchesMedia` | Evaluate nested `@media` blocks, lists, `and`, `or`, `not`, types, comparisons and ranges. Unknown features use three-valued logic. The host can set viewport and device metrics, print, resolution, color depth, dark scheme, forced colors, motion, hover and pointer. Plain `sheet` skips all at-rules. |
| `Cascade.raw`, `get`, `computed` | Read a winning longhand, follow whole-value `var()` substitutions with fallbacks, or supply explicit parent and initial values for inheritance. Missing values yield an empty string from `raw` and `get`. |
| `longhand`, `Parts.parse` | Physical and logical spacing, inset, gap, overflow, alignment, border, outline, column rules, flex, grid tracks, line clamping, list styles, motion paths and [other shorthands](../css_properties/). |
| `UnitContext`, `FontMetrics` | Resolve container and viewport units, writing axes, zoom and supplied font measurements. Missing container axes fall back to the small viewport. |
| `parseLength`, `resolveLength` | Absolute units, em, rem, lh, rlh, viewport units, percentages and typed arithmetic with `calc`, `min`, `max`, `clamp`. `parseLength` preserves an affine percentage term. Use `resolveLength` with a known basis for comparisons between unlike percentage coefficients. |
| `parseColor`, `parseColorWithCurrent` | Straight-alpha sRGB as `0xRRGGBBAA`. All 148 named colors, transparent, 3/4/6/8-digit hex, RGB, HSL, HWB, `color(srgb …)` and nested `color-mix(in srgb, …)` with percentage weights and premultiplied interpolation. The second API takes a packed current color. |
| `box.style`, `box.tracks`, `box.styleWithTracks` | Convert sizing, edges, positioning, flex, alignment and grid declarations. A single grid track or `repeat(n, track)` fits directly in the style. `minmax(auto, 2fr)` uses the same content minimum as `2fr`. For heterogeneous lists, including `repeat(2, 1fr 12px)`, parse into a `Track` slice, set `Template.range` and use `Tree.computeWithTracks`. |

The optional [CSSOM and Typed OM modules](OM.md) add editable declaration blocks, rule lists, a property catalog, typed values and numeric conversions. [Their tests](om_tests.silk) run in the CSS suite.

## Feature queries and color

Use `evaluate` and `evaluateImport` to distinguish malformed input from a
valid query that evaluates to false. `evaluateLimited` applies token,
nesting and storage budgets. Storage is counted in bytes for token offsets.
`evaluateExpanded` joins references into caller-provided scratch space.
[Tests](supports_tests.silk) include invalid references and exhausted budgets.

`parseComponents` retains the source color space and floating channels.
`convertColor` transforms sRGB and its linear form, Display P3 and its
linear form, Adobe RGB, ProPhoto RGB, Rec. 2020, XYZ D50 and D65,
HSL, HWB, Lab, LCH, Oklab and Oklch. HSL and HWB use degrees for hue
and percentages for the other two components. Conversion treats missing
channels as zero and preserves the missing bits for analogous components.
For example, HSL saturation corresponds to LCH chroma. Mixing borrows a
powerless hue after conversion and preserves an explicitly supplied hue
when the color already uses the interpolation space. Use `toSrgb` at display time for the CSS
Color 4 local MINDE gamut mapping. `channelNames(space)` returns one ASCII
channel name per byte in authored order. Use `interpolationMethod` with a
`css.style_cursor.Cursor` and an `Interpolation.absent()` output. It returns
`.Some(true)` after consuming a valid method, `.Some(false)` when absent and
`.None` on malformed input. The cursor and output stay unchanged on failure.
See the [numerical and parser checks](space_tests.silk).

## Nested rules

The three sheet methods preserve the source order of declaration runs interleaved with nested style rules. A nested arm with no explicit `&` uses the parent as an ancestor or the left side of its initial combinator. For example, `.button, #other { &:hover { opacity:.5 } > b { color:blue } }` matches a hovered button itself and its direct `b` children. The parent contributes its greatest selector-list specificity, including nonmatching arms. Nested `@media` and `@layer` use the same options as their top-level counterparts.

The matcher supports `&` as a compound, prefix or suffix, including repeated anchors. Anchors inside functional selectors and in the middle of compounds are unsupported. Style and grouping rules share a depth limit of 24. `StyleBlocks.parse(body).next()` iterates mixed rules and declaration runs. Runs have empty selector text.

## Compiled sheets

For repeated matches, `CompiledSheet.compile(source, &mut bytes)` builds a rule tree directly in caller storage. `sheet.encoded()` borrows that prefix of the buffer. `CompiledSheet.decode(bytes)` validates the version, lengths, nesting and counts before borrowing the encoded bytes. This is a Silk-specific format. It preserves rule names, declaration values and importance, omitting comments between rules. Inspect `sheet.stats` for rule, declaration and unknown at-rule counts.

Use `sheet.nodes().next()` and `node.children()` to traverse the tree without copying. A node has a kind, name, body and absolute start and end byte offsets. Font face and palette descriptors survive as ordered children of extension nodes. Upstream prefixed aliases such as `-webkit-user-select` compile to their standard names.

`sheet.rewrite(edits, &mut storage)` validates sorted edits against the original node boundaries and updates all lengths and counts in a separate buffer. Each edit starts with the original node offset and a value length, both little-endian u32. A zero length drops the entire node. A positive length is followed by the replacement declaration value. Duplicate, overlapping, stale and truncated edits fail. The [Node Wasm compiler](../ui_js/packages/compiler/) uses this for font URL relocation and unsupported records.

Pass `sheet.apply(&mut cascade, path, priority, &conditions, &mut layers)` the same inputs as `layeredSheet` with `Conditions.make(media)`. Set `starting` for starting styles. To evaluate size queries supply `hasContainer`, `containerMedia` and an optional `containerName`. The host selects one container. The replay engine skips inactive subtrees by byte length. It recognizes keyframes and property descriptors but does not animate or activate registrations automatically. Both responsive streaming and compiled sheets evaluate `@supports` declarations with boolean combinations. Validation is partial and feature functions such as `selector()` return false.

## Custom property scopes

`registrations(source, &media, &mut slots)` collects active `@property` definitions and returns the occupied length. Supported syntax descriptors are universal, length, length-percentage, percentage, number, angle and color. Call `cascade.variableScope(slots[..count], parentValues)` with a slice of `Declaration` containing the parent’s already computed custom properties. Keep those slices alive with the cascade. `clear()` retains this scope.

Use `resolve` for scoped lookup, including registered defaults, inheritance, cycles, and layer rollback after substitution. `get` and `raw` still read the local cascade. The result uses CSS text and may require subsequent numeric or color conversion. `parseComponents` exposes floating channels in the interpolation space, with `r`, `g`, `b` in written order and a four-bit `missing` mask.

## Grid track storage

The adapter recognizes `display: grid-lanes` and `inline-grid-lanes`.
Use `grid-template-columns` for vertical stacking or `grid-template-rows`
for horizontal stacking. The default `item-tolerance` is one em. A
nonnegative length overrides it.

For one repeated track, `box.style` accepts integer, `auto-fill` and `auto-fit` repetition. For a heterogeneous list, use `box.styleWithTracks(&cascade, &metrics, &mut storage, &mut cursor)` with a shared `Track` array and a `usize` cursor initialized to zero. This also handles cyclic lists in `grid-auto-columns` and `grid-auto-rows`. Pass `storage[..cursor]` to `tree.computeWithTracks`. Reuse the same storage on resize. The count of automatic repetitions depends on the new available space.

A failing parse returns `.None` and leaves the cursor unchanged. Unused storage may have changed. The helper limits the starting cursor to 65,279. The simpler `box.tracks` returns the expanded length of a fixed list and rejects automatic repetition because the result needs template metadata.

A fixed maximum with a content minimum, such as `minmax(min-content, 56px)`,
uses intrinsic contributions before distributing remaining space.
`min-content` and `max-content` tracks use the corresponding intrinsic width.
`minmax(auto, 15px)` caps the automatic minimum at the fixed maximum.
`fit-content(30px)` clamps growth to the supplied length while retaining
the automatic minimum. Percentage arguments to `fit-content()` are unsupported.

For named lines and rectangular `grid-template-areas`, use
`box.styleWithTracks` for the grid and load its cascade into a reusable
`box.GridNames` index. After parsing each item, resolve it before appending.

```silk
var names: box.GridNames = {}
if (!names.load(&parent)) return false
var s = box.style(&child, &metrics)
if (box.requiresGridNames(&s) && !names.place(&child, &mut s)) return false
```

Keep the parent declaration strings alive through placement. The item stores
signed line numbers, so layout no longer needs the index. Re-resolve the items
after changing the parent template. The index accepts fixed repetitions,
signed occurrences, named spans and area edge aliases. It supports 256 name
entries across both axes, including four per named area. Named automatic
repetition in ordinary templates and escaped identifiers are unsupported.

For a grid item with `grid-template-columns: subgrid` or
`grid-template-rows: subgrid`, use `names.descend(&child, &s)` to map
the parent's line names into the explicitly placed child. Then resolve
grandchildren with `names.place`. Descending changes the index, so save
a copy when processing siblings. Local subgrid line names can use fixed
repetition or `repeat(auto-fill, [name])`. Auto-fill consumes the available
inherited lines after the other names, possibly zero repetitions.

[Grid tests](grid_tests.silk) compare [107 adapted upstream fixtures](grid_cases.silk) from [css-layout](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/layout/tests/fixtures/spec) with parent-relative box geometry. They also check resizing, capacity limits and recovery.

## Boundaries

This subset targets small in-memory stylesheets. Matching streams rules for each subject and lookup scans matched entries. The selector matcher supports up to 32 compounds per branch. Functional lists support complex selectors on the supplied path. Inside `:has()`, nested lists and `:nth-child()` filters can use the candidate’s ancestors and siblings. Escaped tag names, namespace prefixes, class and ID selectors, attribute names and attribute values decode up to 1,024 UTF-8 bytes per component. Quoted attribute strings support CSS escapes and line continuations. Pseudo-element arms never match ordinary elements. Relative selectors in `:has()` allow combinators and up to 128 traversal steps along a path. A match shares a budget of 65,536 compound and sibling checks. Ordinal coefficients and counts have a magnitude limit of 2³¹−1. Full shadow tree traversal and stylesheet imports remain incomplete.

The scanner bounds grouping to 64 levels. Nested media blocks and math expressions allow 24 levels, color mixes 16, functional selectors 12 and whole-value substitution 32 lookups. `resolve` allows 64 variable entries, 64 levels and 512 lookups. Over-limit or unsupported input may be skipped. Property-specific grammar validation is partial. Empty custom declarations, automatic parent traversal and full token serialization remain unsupported. The box adapter uses `get` and requires preprocessing for embedded substitutions. The layout adapter resolves lengths with horizontal writing metrics. [WritingAxes](../layout/README.md#writing-modes) converts a homogeneous formatting context for vertical or sideways layout. Grid gaps support nonnegative percentage components. Flex gaps use only the pixel component. System color roles need a host-supplied palette.

## Verification

Run from the checkout root. [Fixture checks](fixture_tests.silk) use the upstream [stylesheets and Chromium references](fixtures/README.md).

```sh
silk task check css both
silk task bench css both
```

[Tests](tests.silk) adapt the original color, shorthand, cascade and media query cases and check a CSS-sized flex row in the layout engine. The [benchmark](bench.silk) parses and matches a responsive navigation stylesheet for 2,048 link subjects across 16 combinations of width, scheme, hover and active class. Each batch validates a checksum over colors, widths and padding. It reports the median of nine measured batches after one warm-up.

## Computed declaration buffers

`Cascade.customName(index)` enumerates winning local custom properties for parent scope construction. Resolve these values in parent scratch before passing them to a child with `variableScope`. For layout, `Cascade.resolvedInto` substitutes nested variable references in non-custom declarations, then maps logical margin, padding, inset and border edges to physical sides in horizontal writing mode. It respects a local `direction: rtl`. Provide room for both sides of each logical pair and keep the source and scratch alive while using the result. A capacity failure rolls back the destination length. `resolveNumber` evaluates unitless numeric expressions such as line-height ratios.

The [optional Chromium comparison](../ui_js/bench/stylesheets/) checks the computed cascade and resulting geometry of all 423 upstream stylesheet probes. The standard fixture tests run without a browser.

`IndexedSheet.reset(compiled)` prepares a reusable index for large sheets. Call `apply` with the same arguments as `CompiledSheet.apply`. The table stores hints for up to 8,192 selectors. Subsequent selectors use ordinary matching. The filter rejects absent required classes, IDs and tags using the subject, its ancestors and earlier siblings. A collision still runs the matcher. Rebuild the index when replacing the borrowed stylesheet. `Cascade.declarationAt` exposes the matched declarations in source order for style diagnostics.

For a top-down tree walk, [AncestorFilter](ancestor_filter.silk) tracks ancestor names in 4 KiB of counters. Call `clear` once, then push the element, ID and individual class keys before visiting children. Pop the same keys on the way back up. Use `ancestorKey(NameKind.Element, tag)` for a case-insensitive tag key. Classes and IDs are case-sensitive. Compute `ancestorKeys(selector)` once. If `keys.mayMatch(&filter)` is false, that selector cannot match the subject. Otherwise use the regular matcher. For comma-separated alternatives, `collectArmAncestors` writes separate hints into caller storage. Unknown and escaped names can cause extra matches to be checked.

The `:dir()` pseudo-class uses the closest explicit `dir=ltr` or `dir=rtl` in the path. As in the original Silk, `auto` defers to the parent and the root defaults to left-to-right.

`matchesTarget(selectors, path, target, states)` matches generated content and host parts. The final element in `path` is the origin. For `button:hover::before:active`, supply `hover` on the button and `active` in the target state string. `matches` continues to select the element itself. The [target tests](target_tests.silk) cover the two upstream pseudo-element groups, including mixed lists and specificity.

Use `MatchContext.make(limit)` to share a step budget across calls. `matchElement` distinguishes `.Err(.MatchLimit)` from `.Ok(.None)`. `matchElementFiltered` takes an ancestor filter and the keys returned by `collectArmAncestors` for the same selector list. An excluded arm consumes one step. Fill `target` and `states` to select a host part. The exact charges for complex selectors depend on Silk's slice-based tree traversal. For example, the host supplies the index of a sibling directly.

[Sharing analysis](sharing.silk) summarizes which parts of the tree a selector may inspect. `analyzeSelector` returns the read flags and bounds on reuse between siblings in a single pass. Reuse still requires equivalent local state and a compatible ancestor chain.

For namespace-aware matching, set the `namespaceUri` field on elements and attributes, and set `MatchContext.namespaces` to a slice of `NamespaceBinding` values. The empty prefix defines a default for element selectors. It does not apply to unprefixed attributes. A logical pseudo-class such as `:is(.item)` has no implicit namespace restriction on its argument's subject, while `:is(*.item)` explicitly selects a type. The `id` field is the host's typed ID. An attribute named `id` can carry different text. [Selector tests](namespace_tests.silk) cover both cases.

[Invalidation dependencies](dependencies.silk) include names in failed logical arms. `subjectKeys` and `dependencies` write to caller-provided buffers. Short buffers return `.None`. A positive key match still needs full selector matching.

Use `ctx.matchElementRecorded(sel, path, &mut trace)` with a zero-initialized
`MatchTrace` and stable host `node` IDs to track dynamic selector reads.
`trace.watched()` records states and relative selectors even when matching
fails. It combines reads on each of up to eight nodes without allocating.
If `trace.watchOverflow` is set, use the aggregate `trace.reads` for
conservative invalidation across the tree.

For shadow trees, assign each host a nonzero `node` ID. Set each member's
`containingHost` to its immediate host and leave document nodes at zero.
Set `MatchContext.shadowHost` to the active host. Pass the entire root-to-node
path, including enclosing hosts. Ordinary combinators stop at the current host.
`:host()` evaluates the host in its containing tree and `:host-context()`
can also visit ancestors. Both share the caller's work budget.

The media-aware cascade and compiled sheet support `@scope`, including
`to (...)` limits, bare declarations, nesting and `:scope`. Scope
proximity breaks equal-specificity ties before source order. Inspect these
values through `Cascade.priorityAt`. For compiled sheets, set
`Conditions.target` and `targetStates` to resolve individual generated boxes
and host parts separately from their origin. `CompiledSheet.sharing()`
combines positional sharing bounds over the rule tree. With no embedding
stylesheet host, implicit scopes follow the original Silk root convention. This can
differ from Chromium for embedded stylesheets.

## Standalone packages

For a streaming parser without the full UI dependencies, add
`css_syntax = { path = "../silk-modules/css_syntax" }` to your dependencies.
Use `import css_syntax { Rules, Declarations }` to parse borrowed text.
[css_scan](../css_scan/) provides the lower-level scanner and
[css_properties](../css_properties/) exposes property and keyword lookup,
default values and shorthand expansion. The separate package
[layout_style](../layout_style/) provides the computed layout value types.
The [external example](../examples/packages/) passes declarations and
dimensions across the main facade and standalone packages.

## Checked stylesheet compilation

[Diagnostics](diagnostics.silk) uses the same validation pass as the
[WebAssembly compiler](../ui_js/packages/compiler/). Supply buffers for
diagnostics, their labels, and edits (eight bytes per omission).
A strict compile returns `.Rejected` on diagnostics. A permissive one
keeps supported declarations and selector arms. Insufficient capacity
returns an error, including in permissive mode. Inspect `report.entries()`
and `report.name(i)` before reusing the report.

```silk
var items: [16]Diagnostic = {}
var names: [512]u8 = {}
var edits: [512]u8 = {}
var scratch: [4096]u8 = {}
var output: [4096]u8 = {}
var report = Diagnostics.make(items, names, edits)
var result = report.compile(".x {color: red; made-up: 1}", scratch, output, false)
```

The sheet borrows only `output`. The report groups repeated diagnostics.
It covers the UI compiler's supported subset. Full CSS grammar validation
and error recovery for malformed tokens are still open.

## Reading existing stylesheet assets

Use `cssSheetLegacy.native(bytes,limits)` to borrow a compact VCS1 tree
or its versioned SILKSHT envelope. To migrate a compiler-produced SILKCSS
sheet, call `cssSheetLegacy.stage(a,bytes,limits,storage)` and pass the
returned byte range to `cssSheetLegacy.take(storage[..n])` for validation.
Keep the compact result for subsequent loads. The [importer](sheet_legacy.silk)
checks the tables, reserializes the compiler's first token buffer and
compiles it with Silk's supported CSS grammar. This requires the original
token stream and supports SILKCSS v9 and the two v8 catalogs shipped with
the [UI benchmark fixtures](fixtures/silkcss). Hand-built tables without
a source buffer and arbitrary catalog versions are unsupported.

## Reusing compiled styles

Call `SheetProgram.make(groups, rules, frames)` and `load(&sheet, &mut layers)`
to prepare an index over a checked sheet. Keep the sheet storage alive
and immutable until the index is discarded. Conditional entries begin
disabled. `update(&conditions)` returns true when at least one entry
changes eligibility, including a registration or an animation. This
index tracks environmental conditions. Element selector matching and
scope limits are evaluated when applying the sheet.

Each animation's `firstFrame` and `frameCount` select its numeric offsets.
Offsets from one list share a declaration block. Use `prepareDeclarations`
for a block's custom, pending, unit and token values. The VCS1 bytes
retain tokens. To avoid parsing a contextual color on every change, call
`ColorProgram.compile(value.text, ops)` once, then `evaluate(current)` for
each new current color. The program borrows only its operation array and
folds constant mixes. `program.copy(storage)` creates an independent program
in caller-provided space. `evaluateWithPalette` takes the host's colors indexed
by `SystemColor`. Relative color channel expressions can use up to 64
instructions each. Direct parsing tries 24 operations for short inputs and supports up to 272 operations. Compiled
programs use caller storage. `encode` and `decode` use the Silk-specific
VCP1 format. Legacy SILKCSS color tables can be converted directly with
`cssSheetColors.toPostfix` and `fromPostfix`. Both conversions take
caller-owned storage. `ColorProgramStore.load` and `loadTree` retain an
independent copy for later palette and current-color changes. VCP1 uses color space tags 13 and 14 for HSL and HWB in both literals and mixes. Existing VCP1 data remains readable. Older readers may reject programs using these tags. See the [round-trip examples](sheet_colors_tests.silk).

## Computed property values

Use `dimension(source, &context)` to retain percentages as fractions,
including sums such as `calc(10px + 50%)`. `fromDimension` converts
simple dimensions back to [written values](../css_properties/). Use
`sizeIn` or `edge` with a caller-owned `Bounds` for comparisons that
depend on an unknown percentage basis. Each bounds table holds up to
three pairs of limits. Unrepresentable expressions return `None`.
[Tests](bounds_tests.silk) compare deferred and eager evaluation.

The length parser also evaluates `round`, `rem`, `mod`, `hypot`, `abs`
and `sign`. Resolve the basis before applying a stepped operation to a
percentage. `lineHeight` preserves unitless multiples. `blur` accepts
one radius, and `fill` accepts a solid color or a linear gradient with
an explicit angle and two colors. The [layout bridge](box.silk) keeps
display, alignment and scrollbar settings separate from these values.

## Parsing encoded stylesheets

The workspace packages `web_encoding`, `css_lexer`, and `css_syntax` support
a token-based path in addition to the string iterators. Use
`decodeStylesheet` to select the encoding, then `tokenizeDecoded` on the
UTF-8 output. Use `tokenize` directly for UTF-8 files with an optional BOM.
The lexer normalizes line endings, decodes escapes, and matches blocks.

`parseRules` and `parseDeclarations` in `css_syntax.components` operate on
half-open token ranges from this buffer. The standalone `css_syntax`
package also exports them at its root. Pass a rule's body directly to
`parseDeclarations`. The functions return the used length of the caller's
output slice and report the source offset on capacity exhaustion.
See [component tests](component_tests.silk) for examples.

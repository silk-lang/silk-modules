# CSSOM and Typed OM

These modules are optional. The streaming parser and cascade can still run without the catalog or object model.

## Editing declarations

```silk
import css { Declaration }
import css.cssom { StyleDeclaration }
import css.typed_om { StylePropertyMap, UnitValue }

fn main() -> i32 {
  var entries: [8]Declaration = {}
  var bytes: [32]u8 = {}
  var style = StyleDeclaration.make(&mut entries)
  var map = StylePropertyMap.make(&mut style)
  var value = match UnitValue.parse("1.5cm") {
    .Some(v) => v, .None => { return 1 },
  }
  return match map.set("width", value, &mut bytes) {
    .Ok(changed) => changed ? 0 : 2, .Err(_) => 3,
  }
}
```

The borrowed stores above retain source strings and backing arrays. Keep them alive for the lifetime of the store. A successful typed setter or list append can retain its output buffer as declaration text. Use separate buffers for subsequent edits. Read-only serialization uses temporary caller storage and returns `.None` if it runs out of space.

* `css.cssom.lookup` and `item` expose 464 properties, initial values, inheritance and ordered shorthand targets from the original Silk. Names use ASCII case folding. Custom names retain case.
* `StyleDeclaration.parse` resolves duplicates and important priorities. `setCssText` stages a replacement in caller scratch. `setProperty`, `removeProperty` and `clear` report whether the declaration block changed. A read-only block rejects mutations. `get` reads stored entries directly. `getPropertyValue` reconstructs supported shorthands.
* `MediaList` stores comma-separated queries and evaluates them with `Media`. `StyleSheet` stores top-level rules. `item` maps a live index to a stable ID for `rule`. Deleted and replaced rules remain readable and consume slots. Size the array for the total number of inserted rules. `beginReplace` blocks edits until `cancelReplace` or `finishReplace`. An oversized replacement leaves the live list intact. Replacement ignores imports.
* `StyleSheet.apply` matches enabled sheets directly into a cascade, including nested styles and media blocks. Use `rulesFor(id)` and the returned iterator’s `nextNested()` to inspect child rules and post-rule declaration runs. For layer processing, serialize with `cssText` and call `Cascade.layeredSheet`.

## Owned stylesheets

`css.cssom` provides the borrowed stylesheet and declaration views used with
caller-owned storage. `css.om_sheet` provides an owned stylesheet when the host
needs live lists, asynchronous replacement, nested grouping objects and
detached rules. Both paths use the same single-rule parser.

Construct an owned sheet with `StyleSheet.make(allocator, id, constructed)`.
Use a unique ID for each sheet because live lists verify their owner by ID.
Keep rule IDs and `RuleList` handles across mutations. Reacquire references with
`rule` or `ruleMut` after mutation. Rule IDs are scoped to one sheet. The sheet
retains detached rules until it drops, so a retained grouping rule can still be
queried and edited. The list returned by `cssRules` follows the active root
rules. Use `rulesFor(ruleID)` to access child lists.

Read a rule's `ruleType` and `conditionText` through its rule reference.
Use `setConditionText` on the sheet to update media, supports and container
conditions. Use `setKeyText` for offsets and `setKeyframesName` for animation
names. These edits preserve rule IDs. Invalid edits leave the sheet unchanged.
See [stylesheet tests](om_sheet_tests.silk).

`loadResponse` accepts bytes, MIME and origin information supplied by a trusted
loader. MIME, network and decoding failures leave the current rules intact.
`beginReplace` locks constructed sheets until `cancelReplace` or
`finishReplace`. Resource failures release the lock and preserve old rule IDs.
The caller owns the allocator for the lifetime of the sheet.

`css.om_selector` validates selectors for CSSOM setters. The token-based API
accepts caller-owned lexer storage. Static matching is available as a separate
operation since dynamic states, pseudo-elements and unresolved nesting may be
valid without matching the current element.

Use `css.om_document.Documents` to associate sheets with document or
shadow roots. A root created with `createRoot(document)` can also adopt
constructed sheets from the same document. `styleSheets`,
`adoptedStyleSheets` and `finalStyleSheets` return live collection handles.
Pass the owning store back to each handle's `length` and `item`. See
[document collection tests](om_document_tests.silk).

## Typed values

`css.typed_om.StylePropertyMap` provides a mutable view over a declaration block. `getAll` and `StyleValues.parseAll` iterate comma-separated lists for 24 properties. A value containing variables stays together. `reify` distinguishes units, math, colors, keywords and unparsed text. `UnparsedValue.next` exposes text and variable segments with optional fallback source.

`UnitValue.to` converts compatible units. `parseNumeric` accepts units and expressions using `calc`, `min`, `max` and `clamp`, with up to 24 levels of recursion. Relative units cancel when their powers match. For example, `calc(4em / 2em)` converts to the number 2. A length mixed with a percentage retains its type hint and requires a reference length for conversion. Unresolved conversions return `.None`.

## Borrowed store limits

Property validation is partial. Thirteen pair and box shorthands expand into individual entries. Others remain authored values. Serialization preserves most source spelling. Rule insertion checks structure and leaves selector matching to the cascade. Nested rule mutation, specialized at-rule objects, document bindings, automatic owner updates and asynchronous scheduling remain outside this API. Numeric constructors limit magnitudes to 10¹⁰⁰.

## Owned typed values

For editable values with retained numeric expressions, use
`css.typed_values.StyleValues.make(allocator)`. Its `parse` and `parseAll`
methods return values referencing the store's numeric and unparsed
entries. Keep that store alive across edits. Values include keywords,
numbers, colors, transforms, image text and unparsed declarations.

Create a live `css.style_map.StylePropertyMap` with `forDeclaration` or
`forInline`. Pass the value store when reading or writing entries. The
inline version updates the owner's serialized style attribute after
successful edits. Typed writes use `setTypedProperty` and return `TypeError`
for invalid declarations. See [typed value tests](typed_value_tests.silk).

`css.typed_color.CSSColorValue` retains numeric components, units and
`none`. Use `absolute` to inspect coordinates, `to` to obtain another
color space and `serialize` to write CSS. The same conversion code handles
Typed OM, CSS color functions and compiled colors, including analogous
missing components across 15 color spaces. See
[typed color tests](typed_color_tests.silk).

## Geometry and views

The `css_geometry` package supplies DOM points, signed rectangles, quads
and column-major 4×4 matrices. `DOMMatrix.parse` composes CSS transform
functions and rejects lengths that require a font or reference box.
`transformPoint` preserves the homogeneous coordinate. Only view-space
conversion divides by w. `serialize` writes into caller storage and rejects
non-finite coefficients. A 512-byte buffer is sufficient for a 3D matrix.
`DOMRectList` borrows the rectangle slice for its lifetime.

`css_numeric` exposes the numeric operations used by the matrix parser and
Typed OM. Unit values and matrices share binary64 shortest formatting
with the JavaScript engine. The existing `css.numeric` import remains valid.

`css.view` provides CSSOM visibility and scroll queries, document routing,
rectangle aggregation and a `GeometryHost` interface. Implement its node,
fragment, origin and viewport queries using one stable layout snapshot.
`getBoxQuads` requires room for all fragments and leaves the output
untouched on errors. Conversions check every document up to the common
container. Cyclic parent paths return `InvalidHierarchy`. See
[the host fixture](view_tests.silk) and [matrix examples](geometry_tests.silk).

## Owned declarations and computed styles

Use `css.om_declaration.StyleDeclaration` for mutable declarations with
owned values. Pick `Style`, `Keyframe`, `FontFace`, `Page` or `Margin` when
parsing. `css.om_inline.InlineStyle` keeps an element's style attribute in
sync after successful property edits and tracks its mutation revision.
`css.om_media.MediaList` canonicalizes queries and keeps an owned copy of
the result.

`css.om_computed.Engine` builds snapshots from declaration text and an
optional parent snapshot. Keep the text containing custom property names
and the variable store's backing arrays alive while using the engine.
`ComputedStyle` and `ComputedStyleMap` retain the element identity. Supply a
current `Binding` on each read. A binding includes the snapshot index,
attachment state, pseudo and optional layout facts. Check `layoutComplete`
to tell when a resolved value requires additional host measurements.
The typed map uses computed values, keeping percentages independent of
layout. Use `element()` to get the associated element and `keys()` on the
map for an owned snapshot of property names. Read [the computed examples](om_computed_tests.silk) for details.

## Adopted stylesheets

`css.adopted.StyleSheets` borrows compiled sheets, optional font metadata
and a shared layer registry. Supply storage for the entire document to
`StyleSheets.make`. Pass `Fonts.from(&table)` alongside a sheet when the
host needs `fontFaces`. Adoption IDs stay stable through reorder and
replacement. The matched rules report those IDs. `keyframes` and
`fontFaces` return indices into the current order.

Pair a `Scratch` with each worker and registry. `resolveWithInto` reuses
its selector index, matches, cascade and state dependencies across calls.
Provide the ancestor filter appropriate to the path. Set `Conditions.starting`
for a starting-style pass. A container style query needs a `Query` pointing
to the selected container's variable scope. Use `Scratch.candidates` to
materialize precedence order when the inspector needs it. Wait for worker
reads to finish before changing the registry or calling `environment`.
Call `Scratch.reset` before using its storage with a different registry.

`css.adopted_variables.Scopes` retains custom declaration inputs, including
inline text. Keep that backing text immutable until `reset`. One record per
distinct input and parent pair plus room for hash collisions allows partial
restyles. If `canRetain` becomes false, reset before the next style pass.
Registration changes invalidate old scope IDs. The cache respects lexer
limits and compares input bytes and priorities on a hash hit. See
[the adoption tests](adopted_tests.silk) for storage setup, conditional
value substitution and serial and worker resolution.

## Binary storage

`css.sheet_archive.encode` and `decode` add a version and property catalog
fingerprint to the compact Silk rule tree. Persistent archives use the
`SILKSHT` envelope. Keep using `CompiledSheet.encoded` for direct access
to the existing in-memory format. The decoders check lengths and nesting
before making the tree available for adoption.

The SILKCSS version 9 header and keyframe section are available separately
through `readHeader`, `writeHeader`, `readKeyframes` and `writeKeyframes`.
Pass the enclosing section counts in `Bounds` to validate all references.
`css.sheet_tokens`, `css.sheet_values` and `css.sheet_colors` implement
the original Silk token, written-value and color program sections. Whole SILKCSS
archives with the original Silk selector programs require conversion before use with
the native tree. The section readers borrow binary input and caller storage.
Consult [the binary tests](sheet_binary_tests.silk) and
[archive examples](sheet_archive_tests.silk) for lifetime and error handling.

[The adoption benchmark](adopted_bench.silk) checks a responsive layered sheet
over 4,096 elements. It measures indexed resolution and compiled replay,
then compares retained scopes with rebuilding the same sibling scopes.

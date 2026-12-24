# SVG XML compatibility

This package brings the original [SVG XML compatibility cases](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/xml-compatibility)
to Silk. It adapts the XML 1.0 reader and nonvalidating internal subset logic
from the original Silk's `silk.xml.document` to Silk's `std.xml.XmlDoc`. The standard
library's default DTD policy remains unchanged.

Use `Document.parse(allocator, source)` for a namespace-aware, owned tree.
The input can be UTF-8 or UTF-16 in either byte order with or without a BOM.
`doc.tree` exposes the standard Silk document API. The source `encoding`,
`skippedExternalContent`, normalized prolog comments and instructions in
`prolog`, and `attributeIsId(node, index)` are available on the wrapper.
Use `doc.prologInstruction("xml-stylesheet", 0)` to borrow the data of
the first matching instruction. The occurrence index counts only
instructions with that target. The first tree node is the document
element. Node indexes exclude the prolog.

`doc.attributeCount()` sums the current attributes across the tree,
including namespace declarations. `doc.valueAttributeCount(node)`
excludes declarations on that element. Use `setAttribute` to set a
value by namespace and local name, then `tree.snapshot` and `tree.restore`
as needed. Introducing an unbound namespace copies the tree once to add a
fresh prefix. Existing bindings and unqualified attributes use the ordinary
in-place update path.

`PseudoAttributes.parse` reads XML stylesheet instructions. It accepts XML
Names, normalizes references and preserves literal whitespace. Use
`parseWithLimits` and `PseudoLimits` for separate input, attribute, retained
storage and reference-expansion budgets.

`svgSource(allocator, &doc.tree)` returns a normalized SVG buffer for the
existing renderer. It maps SVG names and XLink and XML attributes to the
renderer vocabulary and omits foreign subtrees. For a single call, use
`svg.xml_compatibility.render.render(allocator, source, width, height, pixels, faces)`.
The existing static `svg.render` keeps its lightweight borrowed reader.

Use `svgSourceWithExtensions(allocator, &doc.tree, languages, extensions)`
to supply ordered language preferences and supported extension URIs.
Every token in `requiredExtensions` must match a supported URI exactly.
The [conditional processing tests](conditional_tests.silk) cover all six
upstream groups, including language ranking and direct child selection.
The strict `selectSwitchChild` API expects an SVG namespace. The source
adapter also accepts bare SVG fragments.

## Limits

This is a nonvalidating XML processor. The reader parses internal DTD
declarations, expands internal general and parameter entities and supplies
normalized attribute defaults. External identifiers never trigger file or
network access. Incomplete external content is reported on the document.
Input and normalized buffers are capped at 64 MiB each. Expansion defaults
to 8 MiB with a depth of 32 and 262,144 references. Declaration and default
attribute tables are limited to 4,096 entries each. The standard parser
limits nesting and per-element attributes to 128. The SVG renderer applies
its own smaller limits after normalization.

## Verify

```sh
silk task check svg both
silk task optimized svg both
python3 svg/xml_conformance/check.py --backend direct --report build/xml-direct.json
python3 svg/xml_conformance/check.py --backend llvm --offline --report build/xml-llvm.json
```

The SVG checks cover the 23 upstream cases in [five groups](tests.silk).
The content and encoding groups check expanded names, XML declarations,
processing instructions, internal entities, defaults and ID typing.
The malformed group checks rejection and resource limits. The remaining
groups exercise pseudo-attributes and repeated mutation and restoration.
The [rendering check](../tests.silk) compares a rendered SVG
with namespace filtering, entity replacement and a defaulted height. The
[W3C runner](../xml_conformance/main.silk) reads each supplied file and emits
one verdict per path. The Python 3.12 driver downloads the pinned archive
to `build/xmlconf` and verifies its SHA-256 before extraction. It uses
`SILK` when set. Both backends passed 1,899 of 1,899 selected cases at
`-O3` on Linux x86-64. The original XML 1.0 Fifth Edition namespace-aware
selection skips 274 XML 1.1 cases, 310 for earlier editions only, nine
namespace-unaware cases, 27 optional errors and 66 malformed cases requiring
external entity access. The W3C suite checks parse outcomes. It does not
compare the resulting tree or rendered pixels.

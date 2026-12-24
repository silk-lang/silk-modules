# CSS properties

Add `css_properties = { path = "../silk-modules/css_properties" }` to a
Silk package's dependencies. Consumers need only the two local scanner
and syntax dependencies included with this checkout.

```silk
import css_properties { lookup, longhand }

fn main() -> i32 {
  var p = match lookup("margin") { .Some(v) => v, .None => { return 1 }, }
  if (p.longhandAt(3) != "margin-left") return 2
  if (longhand(p.name, "1px 2px 3px", p.longhandAt(3)) != "2px") return 3
  return 0
}
```

The catalog lists 464 properties. Use `item` for enumeration and
`lookup` for ASCII case-insensitive names and aliases. Each property
exposes initial text, inheritance, canonical spelling and ordered targets.
`lookupKeyword` and `keywordName` round-trip all 337 distinct spellings
in the original Silk's keyword enum at f87d615, including mixed-case SVG keywords.
The original Silk's separate count constant says 334.

`longhand` returns slices of the input or static defaults. An empty
string means the target is unrelated, invalid or unsupported. All
catalog targets accept CSS-wide values. Other grammars include box and
logical edges, flex, grid lines and auto-flow tracks, columns, line
clamping, text wrapping, list styles, offset motion and one background
layer. Multiple layers can require joining disjoint slices and are
outside this borrowed interface. The helpers split written values.
Callers still need to validate individual longhands and resolve variables.

The text-box and emphasis functions decode CSS strings and keywords.
See [conversion checks](../css/text_value_tests.silk) and
[shorthand examples](../css/property_tests.silk).

The code is derived from [Silk CSS](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules).
The small forwarding files under `css_properties/` let checkout-root
and package builds share the implementations.

## Writing values

`Written` represents borrowed text, numbers, lengths, percentages,
colors, sequences, functions and arithmetic expressions. Its percentage
uses the authored number, so `Written.Percent(50)` means 50%.
`writeNumber`, `writeValue` and `writeDeclaration` return the number of
bytes written to a caller buffer. On failure the buffer may hold a prefix.
Numbers use at most six fractional digits and half-even rounding.
Text and unit suffixes are emitted verbatim. Validate untrusted input
before using these helpers. The recursion limit is 128.

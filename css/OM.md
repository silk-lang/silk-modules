# CSSOM and Typed OM

These modules are optional. The streaming parser and cascade can still run without the catalog or object model.

## Editing declarations

```vel
import css { Declaration }
import css.cssom { StyleDeclaration }
import css.typed_om { StylePropertyMap, UnitValue }

fn main() -> i32 {
  entries: [8]Declaration = {};
  bytes: [32]u8 = {};
  style := StyleDeclaration.make(&mut entries);
  map := StylePropertyMap.make(&mut style);
  value := match UnitValue.parse("1.5cm") {
    .Some(v) => v, .None => { return 1; },
  };
  return match map.set("width", value, &mut bytes) {
    .Ok(changed) => changed ? 0 : 2, .Err(_) => 3,
  };
}
```

All stores borrow source strings and backing arrays. Keep them alive for the lifetime of the store. A successful typed setter or list append can retain its output buffer as declaration text. Use separate buffers for subsequent edits. Read-only serialization uses temporary caller storage and returns `.None` if it runs out of space.

* `css.cssom.lookup` and `item` expose 464 properties, initial values, inheritance and ordered shorthand targets from Silk. Names use ASCII case folding. Custom names retain case.
* `StyleDeclaration.parse` resolves duplicates and important priorities. `setCssText` stages a replacement in caller scratch. `setProperty`, `removeProperty` and `clear` report whether the declaration block changed. A read-only block rejects mutations. `get` reads stored entries directly. `getPropertyValue` reconstructs supported shorthands.
* `MediaList` stores comma-separated queries and evaluates them with `Media`. `StyleSheet` stores top-level rules. `item` maps a live index to a stable ID for `rule`. Deleted and replaced rules remain readable and consume slots. Size the array for the total number of inserted rules. `beginReplace` blocks edits until `cancelReplace` or `finishReplace`. An oversized replacement leaves the live list intact. Replacement ignores imports.
* `StyleSheet.apply` matches enabled sheets directly into a cascade, including nested styles and media blocks. Use `rulesFor(id)` and the returned iterator’s `nextNested()` to inspect child rules and post-rule declaration runs. For layer processing, serialize with `cssText` and call `Cascade.layeredSheet`.

## Typed values

`css.typed_om.StylePropertyMap` provides a mutable view over a declaration block. `getAll` and `StyleValues.parseAll` iterate comma-separated lists for 24 properties. A value containing variables stays together. `reify` distinguishes units, math, colors, keywords and unparsed text. `UnparsedValue.next` exposes text and variable segments with optional fallback source.

`UnitValue.to` converts compatible units. `parseNumeric` accepts units and expressions using `calc`, `min`, `max` and `clamp`, with up to 24 levels of recursion. Relative units cancel when their powers match. For example, `calc(4em / 2em)` converts to the number 2. A length mixed with a percentage retains its type hint and requires a reference length for conversion. Unresolved conversions return `.None`.

## Limits

Property validation is partial. Thirteen pair and box shorthands expand into individual entries. Others remain authored values. Serialization preserves most source spelling. Rule insertion checks structure and leaves selector matching to the cascade. Nested rule mutation, specialized at-rule objects, document bindings, automatic owner updates and asynchronous scheduling remain outside this API. Typed values lack computed-style bindings, image and transform objects, a persistent math expression tree and general symbolic simplification. Numeric constructors limit magnitudes to 10¹⁰⁰.

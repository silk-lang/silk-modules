# Font integer sets

Adapted from [Fontations via the original Silk](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/src/collections/int_set). Add `font_sets = { path = "../fonts/int_set" }` to the consuming package’s dependencies. The module has no font file or platform dependencies.

```silk
import font_sets { U32Set, encode, decode }
import std.mem.allocator { AllocRef }
import std.mem.layout { AllocError }

fn roundTrip(a: AllocRef) -> Result<bool, AllocError> {
  var ids = U32Set.empty(a)
  try ids.insertRange(0, 17)
  var bytes = try encode(a, &ids)
  var result = try decode(a, bytes.asBytes(), 0, 65535, 128)
  return .Ok(match result {
    .Some(v) => v.remaining.len == 0 && ids.equals(&v.set),
    .None => false,
  })
}
```

Use `IntSet<T>` for an ordered domain such as glyph IDs or name IDs. It can represent a set or its complement, with constant-time inversion. Use `IntSetHashSet<T>` when sets themselves are keys. The seven built-in domain types support `Display`. `writeDisplay` formats the set.

Use `U32Set` for sparse unsigned keys, inclusive range edits, double-ended iteration and set operations. Pages cover 512 keys. Use `BitPage` methods for individual fixed-size pages. If you change its public words directly, call `recomputeLength()` before querying the length. For sets, use the seeded hash with `equals` to resolve collisions. Physical storage order can differ between equal sets.

The sparse codec writes a breadth-first tree using two, four, eight or 32 branches. `encode` chooses the smallest byte count and `toSparseBitSetWithBf` requests a particular format. Two-way trees exceeding the header height limit use four branches. `encodeInverted` encodes the gaps in a set without first allocating the entire 32-bit universe. All encodings collapse filled subtrees. The decoder takes an additive bias, inclusive maximum and maximum count. It returns an owned set and the borrowed input suffix on success, `.None` for malformed data or a size violation, and an allocation error if storage fails.

From the modules checkout, run `silk task check fonts/int_set both` and `silk task optimized fonts/int_set both`.

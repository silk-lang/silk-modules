# OpenType values

This package ports [font-types](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/types). Add `font_types = { path = "../fonts/types" }` to a Silk package’s dependencies, adjusting the relative path as needed.

```silk
import font_types { BigEndian, Fixed, Int24, readScalar }

fn sample() -> bool {
  var bytes: [3]u8 = {254, 29, 192}
  var v = match readScalar<Int24>(bytes[..]) {
    .Some(value) => value,
    .None => { return false },
  }
  var encoded = BigEndian<Fixed>.fromValue(Fixed.fromF64(1.5))
  return v.toI32() == -123456 && encoded.get().toBits() == 98304
}
```

- `readScalar<T>` requires the exact encoded width. `writeScalar<T>` writes a prefix of a destination large enough to hold the value. The signed and unsigned 24-bit constructors clamp large inputs. Use `checkedNew` to reject values outside the range.
- `Tag.newChecked` pads short text with spaces. `Tag.fromU32` retains arbitrary binary tags, and `validate` checks them separately.
- `Nullable<Offset16>`, `Nullable<Offset24>` and `Nullable<Offset32>` preserve a zero offset as a null reference. `HeaderRead` pairs a fixed header length with a typed decoding function. `TableDataRef.new` checks the length before the function can borrow the full table through `header()`.
- The six fixed-point types expose wrapping, saturating and checked arithmetic as methods. `Fixed` and `F26Dot6` also support rounded multiplication and division. `std.fmt.Display` and `Debug` write the shortest round-tripping decimal. Use `writeFormatted` for precision, alignment, sign and padding.
- The geometry helpers cover the point, vector, rectangle and affine operations used with font coordinates. Arithmetic uses named methods. The default constructors for IDs, tags and nullable offsets are named `defaults()`.

From the modules checkout run `silk --root fonts/types --backend=direct -O3 --cfg allocChecks -o build/font-types fonts/types/tests.silk` and execute `build/font-types`. Use `--backend=llvm` to repeat on LLVM. The suite includes every signed 24-bit value, every 16-bit fixed-point representation, and the upstream sample ranges for the wider formats.

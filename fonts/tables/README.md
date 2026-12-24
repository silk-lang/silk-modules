# Borrowed OpenType table readers

Import the family you need, for example `fonts.tables.cmap` or `fonts.tables.os2`.
The 52 modules expose 313 table and subtable layouts, 93 records, 36 format
unions and two additional variable-length readers. Importing the font shaper
does not pull in these readers. They retain a borrowed slice of the input and
allocate no heap storage.

```silk
import fonts.directory { FontRef }
import fonts.tables.cmap

fn firstOffset(font: &FontRef) -> Option<u32> {
  var table = match cmap.Cmap.open(font) { .Ok(v)=>v, _=>{return .None} }
  if (table.numTables() == 0) return .None
  var record = match cmap.EncodingRecord.readAt(
    table.offsetData(),table.encodingRecordsByteRange().start
  ) { .Ok(v)=>v, _=>{return .None} }
  return .Some(record.subtableOffset())
}
```

- Use `read(data)` with a table slice or `open(&font)` for a tagged layout.
  Supply extra count, format and stride arguments in the order shown in
  the reader, for example `hmtx.Hmtx.read(bytes, numberOfHMetrics)`.
  Use `readAt(data, position, ...)` for records to retain the enclosing offset base.
- Each field has a `...ByteRange()` accessor with a start and an exclusive end.
  Fixed ranges are compiled into constants. The reader caches variable ends
  and checks sizes with saturating arithmetic. `minByteRange()` reports the
  declared extent. `minTableBytes()` returns an empty slice for a truncated
  extent. `offsetData()` retains all the supplied bytes.
- As in the original Silk generated readers, a valid fixed header can describe an array
  extending past the available bytes. Check `range.valid(data)` to distinguish
  truncation from an empty array. Missing optional fields return `.None`.
  Malformed required scalar reads return zero, and unavailable arrays return
  an empty slice. A record with a missing mandatory prefix fails at construction.
  GPOS value records permit a partial prefix. Use
  [`gpos.ValueRecord.new(data, offset, format)`](../gpos_values.silk) to read
  placements, advances and device or variation index offsets individually.
- A format union such as `cmap.CmapSubtable` selects the concrete layout.
  Unknown formats report `.InvalidFormat` with the offending discriminant.

## Scope

The generated API exposes the binary layouts. Integer widths and signedness
are preserved, including signed 24-bit values and timestamps. Fixed-point values
use their signed wire integers. Tags, glyph IDs, offsets, enums and flags use
native integers. Nullable offsets use zero for null. Arrays and nested records
are borrowed byte strings. The generic lookup readers share one physical layout
per format. Match on the union and read the concrete subtable at its offset.

The original Silk trait implementations, custom array iterators, automatic offset resolution,
synthetic default tables, debug formatting and the handwritten extension methods
are not generated here. Use [the font APIs](../README.md) for higher-level tasks.
The CFF containers use [`cff_index`](../cff_index.silk) and
[`cff_model`](../cff_model.silk). AAT state machine helpers live in
[`aat_tables`](../aat_tables.silk), [`morx`](../morx.silk) and
[`aat_kern`](../aat_kern.silk). These APIs differ from the original Silk's typed wrappers.

## Reproduce

Run from the Silk modules root, with the
[pinned original Silk modules checkout](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/src)
at `../modules`. Pass `--source /path/to/lib/fonts/modules/parse/src` to
either script to use a different checkout.

```sh
python3 -B fonts/tables/generate.py --check
SILK=silk python3 -B fonts/tables/check.py
```

The check regenerates in memory, compares every module, then compiles and
runs all 444 reader entry points under Direct and LLVM with allocation checks.
It exercises all 1,733 field ranges, header truncation, record bounds and
[nonzero wire fixtures](../table_tests.silk). Use `--backend direct` or
`--backend llvm` to select one backend. The wire fixtures also run in
`fonts/tests.silk`.

Regenerate with `python3 -B fonts/tables/generate.py`. The generator hashes
the ordered source names and normalized UTF-8 data. Review changes in the
source schemas and update the digest and expected counts when upgrading.
The generated files and [shared helpers](fields.silk) carry Fontations'
[MIT](../LICENSE-MIT) or [Apache 2.0](../LICENSE-APACHE) license.

# Web encodings

The module exposes the WHATWG Encoding Standard decoders and the CSS Syntax 3
stylesheet encoding algorithm. It works on complete input byte slices. No
platform codecs or dynamic allocations are needed.

```silk
import web_encoding as enc

fn main() -> i32 {
  var buffer: [128]u8 = {}
  var result = enc.decodeStylesheet("\x82\xa0", enc.label("sjis"), .None, buffer)
  return match result { .Ok(sheet) => sheet.bytes.len == 3 ? 0 : 1, _ => 2 }
}
```

Use `decode(data, encoding, buffer)` to select a decoder directly. The stylesheet
entry point consumes one BOM, then falls back to the protocol label, an exact
`@charset` declaration within the first 1024 bytes, the environment encoding
and finally UTF-8. Pass the returned source encoding to imported sheets.
The returned UTF-8 borrows the buffer. Lexical preprocessing is separate.
Malformed input produces replacement characters according to each decoder.
If the next scalar would exceed capacity the error reports the input offset
within the decoder, measured after any consumed BOM.

Run `python3 web_encoding/generate.py` at the workspace root with a sibling
`modules` checkout to repack the pinned WHATWG data. The generated tables
include the upstream BSD-3-Clause license. The BMP tables use two bytes per
entry. Big5 and the GB18030 range table use three bytes per scalar.
Tests are in `css/encoding_tests.silk` and run with the CSS suite.

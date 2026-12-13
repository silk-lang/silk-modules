# Web fonts

A pure Vel port of [Silk font-web](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/web). Decode WOFF 1.0 or 2.0, use the result with [fonts](../fonts/README.md) and read top-level `@font-face` rules from CSS.

## Load a WOFF font

Run from the checkout root so the example can find the fixture.

```vel
import webfonts
import fonts
import std.fs
import std.mem.allocator { AllocRef }
import std.mem.system { makeSystemAllocator }

fn main() -> i32 {
  sys := makeSystemAllocator();
  a := AllocRef.from(&mut sys);
  input := match fs.readFile(a, "webfonts/fixtures/noto.woff") {
    .Ok(b) => b, .Err(_) => { return 1; },
  };
  bytes := match webfonts.decode(a, input.asBytes()) {
    .Ok(b) => b, .Err(_) => { return 2; },
  };
  face := match fonts.parse(bytes.asStr(), 0) {
    .Some(f) => f, .None => { return 3; },
  };
  glyphs: [32]fonts.Glyph = {};
  result := match fonts.shape(&face, "Hello Wörld!", glyphs[..]) {
    .Ok(r) => r, .Err(_) => { return 4; },
  };
  if (result.len != 12 || result.advance != 5756) return 5;
  return 0;
}
```

The face borrows the decoded bytes. Keep them alive and unchanged while the face is in use.

- `detect` recognizes TrueType, OpenType, collections, WOFF and WOFF2 by signature.
- `decode` returns an owned byte buffer. Raw TTF, OTF and TTC inputs are copied by signature. The WOFF reader uses [compression](../compression/) to inflate each table into its final sfnt position, checks the original table checksums and recalculates the whole-font checksum adjustment.
- `decodedSize` and `decodeInto` support caller-owned storage. The former checks WOFF directory structure and size limits. The latter also validates the compressed streams and checksums. Discard partial output on error.
- `encodeStored` writes a single sfnt as WOFF using uncompressed tables. A round trip can change table order, padding and `head.checkSumAdjustment`.

WOFF output is capped at 256 MiB and 4,095 tables. The decoder requires a sorted directory with distinct tags, aligned non-overlapping table ranges and a matching declared sfnt size. Metadata and private blocks are discarded. The [WOFF2 decoder](woff2.vel) uses Vel’s Brotli decoder and reconstructs transformed glyf, loca and hmtx tables. It accepts standalone fonts and shared-table collections, with up to 4095 tables per face. As in Silk, transformed hmtx requires transformed glyf. Reconstructed glyph padding can change the total sfnt size. For WOFF2, `decodedSize` and `decodeInto` therefore perform a full decode using temporary system storage. Prefer `decode` for one pass with your allocator. This module handles containers. Applications accepting arbitrary fonts still need a font sanitizer.

## Select a stylesheet source

```vel
import webfonts
import std.text { eq }

fn main() -> i32 {
  sheet := webfonts.parseStylesheet("@font-face { font-family: Demo; src: local(Demo), url(demo.woff) format(woff); unicode-range: U+4??; }");
  face := match sheet.next() { .Some(r) => r, .None => { return 1; }, };
  url := match face.url() { .Some(s) => s, .None => { return 2; }, };
  if (!eq(url, "demo.woff") || !face.covers(0x410)) return 3;
  return 0;
}
```

The stylesheet iterator borrows its CSS. Each rule exposes `family`, `weight`, `width`, `style`, oblique `degrees`, `display`, source and Unicode range text. `covers` accepts single code points, inclusive ranges and trailing wildcards. `sources()` iterates local and URL entries with their format and technology hints. `url()` skips local fonts, unsupported formats and unsupported technologies. Unhinted URLs are allowed. Explicit technologies are limited to `features-opentype`.

The parser uses [css](../css/) tokenization. Nested at-rules are skipped. Quotes are removed, while CSS escapes and internal whitespace are preserved. URLs remain as written for the caller to resolve and fetch. WOFF2 is eligible in source order. The upstream HTTP client and URL resolution are outside this module.

## Verification

```sh
vel task check webfonts both
vel task optimized webfonts both
vel task bench webfonts both
```

[Tests](tests.vel) compare individual tables to the original TTF and OTF, verify the sfnt checksum, rewrap and decode stored tables, and shape text. The transformed WOFF2 fixtures are compared byte for byte with Silk’s output. Tests also cover a two-face collection, compact directory integers, invalid directory ranges, stream corruption, bad checksums, target capacity and stylesheet selection. [The benchmark](bench.vel) measures 128 Roboto Flex decodes into reused storage, including decompression and sfnt checksums. File loading and whole-output Adler-32 fingerprints are outside the timed interval.

## Fixtures

The fonts and stylesheet under `fixtures/` are unchanged from [Silk font-web tests](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/web/tests).

- Noto Sans Regular, copyright 2015 Google Inc., is distributed under the [SIL Open Font License 1.1](fixtures/Noto-LICENSE-OFL.txt).
- Roboto Flex, copyright 2017 The Roboto Flex Project Authors, is distributed under the [SIL Open Font License 1.1](fixtures/RobotoFlex-LICENSE-OFL.txt).
- The three-glyph CFF sample was built by the source project's fontTools fixture generator.
- `inter.css` is the Google Fonts stylesheet snapshot used by Silk. Its 14 subsets exercise rule parsing and Unicode coverage. The tests read the local file and never fetch the linked fonts.

The WOFF2 files and decoded references come from the same upstream font-web fixtures. Inter 400, Copyright 2020 The Inter Project Authors, is also under the SIL Open Font License 1.1.

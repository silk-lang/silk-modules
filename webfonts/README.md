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
- `decode` returns an owned byte buffer. Raw TTF, OTF and TTC inputs are copied by signature. The WOFF reader uses [compression](../compression/) to inflate each table and writes the tables in tag order with fresh table checksums and a recalculated whole-font checksum adjustment.
- `decodedSize` and `decodeInto` support caller-owned storage. The former checks the WOFF header and directory bounds. The latter also inflates the tables. Discard partial output on error.
- `decodeDetailed` also reports the input offset where reading stopped, like Silk's `WebFontError`. Offsets are exact for format detection and WOFF 1.0. WOFF2 errors report offset 0.
- `encodeStored` writes a single sfnt as WOFF using uncompressed tables. A round trip can change table order, padding and `head.checkSumAdjustment`.
- `write`, `writeCollection`, `sortByTag` and `inflateInto` are the sfnt and zlib building blocks of the decoders, as in Silk.

As in Silk, the WOFF 1.0 decoder checks only the header, bounds and sizes. It accepts an unsorted directory, repeated tags, overlapping or unaligned table data, a wrong declared size, any sfnt flavor, stale table checksums and bytes after a zlib stream. The sum of the declared table lengths is capped at 256 MiB. Metadata and private blocks are discarded. `decodeStrict`, `decodedSizeStrict` and `decodeIntoStrict` additionally require a TrueType or OpenType flavor, at most 4,095 tables, a sorted directory with distinct tags, aligned non-overlapping table ranges, valid metadata and private blocks, a matching declared size and valid table checksums, and cap the output at 256 MiB. The [WOFF2 decoder](woff2.vel) uses Vel’s Brotli decoder and reconstructs transformed glyf, loca and hmtx tables. It accepts standalone fonts and shared-table collections, with up to 4095 tables per face. As in Silk, transformed hmtx requires transformed glyf. Reconstructed glyph padding can change the total sfnt size. For WOFF2, `decodedSize` and `decodeInto` therefore perform a full decode using temporary system storage. Prefer `decode` for one pass with your allocator. This module handles containers. Applications accepting arbitrary fonts still need a font sanitizer.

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

The stylesheet iterator borrows its CSS. Each rule exposes `family`, `weight`, `width`, `style`, oblique `degrees`, `display`, source and Unicode range text. `covers` accepts single code points, inclusive ranges and trailing wildcards. `sources()` iterates local and URL entries with their format and technology hints. `url()` skips local fonts, unsupported formats and unsupported technologies. `loadable()` returns the corresponding source index. Silk’s selection policy accepts unhinted URLs and variation format aliases, skipping Graphite and incremental transfer.

The parser uses [css](../css/) tokenization. Nested at-rules are skipped. As in Silk, `font-family` must be one string or a sequence of identifiers, otherwise the declaration is dropped. The borrowed fields preserve escapes and whitespace inside quotes. For owned text, `rule.familyName(allocator)` and `source.decodedName(allocator)` decode CSS escapes and join unquoted name components with a single space.

Silk's `parse(css, base)` stores resolved sources. The same values are available on demand: `source.resolvedUrl(allocator, base)` unescapes a `url()` and resolves it against `base`, keeping it as written when either does not parse, and `rule.resolvedUrl(allocator, base)` does the same for the first loadable source. `source.formatName(allocator)` and `source.techName(allocator)` return the unescaped hints in lowercase, joined with commas.

## Fetch a remote stylesheet

Import [`webfonts.fetch`](fetch.vel) and supply a host implementation of `fetch.Http`. Its `get` method receives the encoded URL, User-Agent, Accept header and a 32 MiB response limit. The host enforces that limit while reading, writes the body and any redirect destination into the provided buffers, and returns the HTTP status. The helper also checks the size and rejects non-2xx statuses. Host code controls network access and redirect policy.

`fetch.stylesheet(allocator, client, url)` returns a sheet owning its body and effective URL. Iterate `sheet.rules()` while the sheet is alive. Resolve the first supported source with `fetch.resolve(allocator, &rule, sheet.finalUrl.asStr())` or load and decode it with `fetch.face(allocator, client, &rule, sheet.finalUrl.asStr())`. Use `fetch.font(allocator, client, url)` for a known URL. The [fixture client](fetch_tests.vel) exercises a redirect, source resolution, WOFF2 decoding and HTTP errors offline.

## Verification

```sh
vel task check webfonts both
vel task optimized webfonts both
vel task bench webfonts both
```

[Tests](tests.vel) compare individual tables to the original TTF and OTF, verify the sfnt checksum, rewrap and decode stored tables, and shape text. The transformed WOFF2 fixtures are compared byte for byte with Silk’s output. Tests also cover a two-face collection, compact directory integers, invalid directory ranges, stream corruption, bad checksums, target capacity and stylesheet selection. [The benchmark](bench.vel) measures 128 Roboto Flex decodes into reused storage, including decompression and sfnt checksums. File loading and whole-output Adler-32 fingerprints are outside the timed interval.

## Fixtures

The fonts and stylesheet under `fixtures/` are unchanged from [Silk font-web tests](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/web/tests).

- Noto Sans Regular and Bold, copyright 2015 Google Inc., is distributed under the [SIL Open Font License 1.1](fixtures/Noto-LICENSE-OFL.txt).
- Roboto Flex, copyright 2017 The Roboto Flex Project Authors, is distributed under the [SIL Open Font License 1.1](fixtures/RobotoFlex-LICENSE-OFL.txt).
- The three-glyph CFF sample was built by the source project's fontTools fixture generator.
- `inter.css` is the Google Fonts stylesheet snapshot used by Silk. Its 14 subsets exercise rule parsing and Unicode coverage. The tests read the local file and never fetch the linked fonts.

The WOFF2 files and decoded references come from the same upstream font-web fixtures. Inter 400, Copyright 2020 The Inter Project Authors, is also under the SIL Open Font License 1.1.

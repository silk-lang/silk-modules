# Web fonts

A pure Silk port of [the original Silk font-web](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/web). Decode WOFF 1.0 or 2.0, use the result with [fonts](../fonts/README.md) and read top-level `@font-face` rules from CSS.

## Load a WOFF font

Run from the checkout root so the example can find the fixture.

```silk
import webfonts
import fonts
import std.fs
import std.mem.allocator { AllocRef }
import std.mem.system { makeSystemAllocator }

fn main() -> i32 {
  var sys = makeSystemAllocator()
  var a = AllocRef.from(&mut sys)
  var input = match fs.readFile(a, "webfonts/fixtures/noto.woff") {
    .Ok(b) => b, .Err(_) => { return 1 },
  }
  var bytes = match webfonts.decode(a, input.asBytes()) {
    .Ok(b) => b, .Err(_) => { return 2 },
  }
  var face = match fonts.parse(bytes.asStr(), 0) {
    .Some(f) => f, .None => { return 3 },
  }
  var glyphs: [32]fonts.Glyph = {}
  var result = match fonts.shape(&face, "Hello Wörld!", glyphs[..]) {
    .Ok(r) => r, .Err(_) => { return 4 },
  }
  if (result.len != 12 || result.advance != 5756) return 5
  return 0
}
```

The face borrows the decoded bytes. Keep them alive and unchanged while the face is in use.

- `detect` recognizes TrueType, OpenType, collections, WOFF and WOFF2 by signature.
- `decode` returns an owned byte buffer. Raw TTF, OTF and TTC inputs are copied by signature. The WOFF reader uses [compression](../compression/) to inflate each table and writes the tables in tag order with fresh table checksums and a recalculated whole-font checksum adjustment.
- `decodedSize` and `decodeInto` support caller-owned storage. The former checks the WOFF header and directory bounds. The latter also inflates the tables. Discard partial output on error.
- `decodeDetailed` also reports the input offset where reading stopped, like the original Silk's `WebFontError`. Offsets are exact for format detection and WOFF 1.0. WOFF2 errors report offset 0.
- `encodeStored` writes a single sfnt as WOFF using uncompressed tables. A round trip can change table order, padding and `head.checkSumAdjustment`.
- `write`, `writeCollection`, `sortByTag` and `inflateInto` are the sfnt and zlib building blocks of the decoders, as in the original Silk.

As in the original Silk, the WOFF 1.0 decoder checks only the header, bounds and sizes. It accepts an unsorted directory, repeated tags, overlapping or unaligned table data, a wrong declared size, any sfnt flavor, stale table checksums and bytes after a zlib stream. The sum of the declared table lengths is capped at 256 MiB. Metadata and private blocks are discarded. `decodeStrict`, `decodedSizeStrict` and `decodeIntoStrict` additionally require a TrueType or OpenType flavor, at most 4,095 tables, a sorted directory with distinct tags, aligned non-overlapping table ranges, valid metadata and private blocks, a matching declared size and valid table checksums, and cap the output at 256 MiB. The [WOFF2 decoder](woff2.silk) uses Silk’s Brotli decoder and reconstructs transformed glyf, loca and hmtx tables. It accepts standalone fonts and shared-table collections, with up to 4095 tables per face. As in the original Silk, transformed hmtx requires transformed glyf. Reconstructed glyph padding can change the total sfnt size. For WOFF2, `decodedSize` and `decodeInto` therefore perform a full decode using temporary system storage. Prefer `decode` for one pass with your allocator. This module handles containers. Applications accepting arbitrary fonts still need a font sanitizer.

## Select a stylesheet source

```silk
import webfonts
import std.text { eq }

fn main() -> i32 {
  var sheet = webfonts.parseStylesheet("@font-face { font-family: Demo; src: local(Demo), url(demo.woff) format(woff); unicode-range: U+4??; }")
  var face = match sheet.next() { .Some(r) => r, .None => { return 1 }, }
  var url = match face.url() { .Some(s) => s, .None => { return 2 }, }
  if (!eq(url, "demo.woff") || !face.covers(0x410)) return 3
  return 0
}
```

The stylesheet iterator borrows its CSS. Each rule exposes `family`, `weight`, `width`, `style`, oblique `degrees`, `display`, source and Unicode range text. `covers` accepts single code points, inclusive ranges and trailing wildcards. `sources()` iterates local and URL entries with their format and technology hints. `url()` skips local fonts, unsupported formats and unsupported technologies. `loadable()` returns the corresponding source index. The original Silk’s selection policy accepts unhinted URLs and variation format aliases, skipping Graphite and incremental transfer.

The parser uses [css](../css/) tokenization. Nested at-rules are skipped. As in the original Silk, `font-family` must be one string or a sequence of identifiers, otherwise the declaration is dropped. The borrowed fields preserve escapes and whitespace inside quotes. For owned text, `rule.familyName(allocator)` and `source.decodedName(allocator)` decode CSS escapes and join unquoted name components with a single space. A hex escape consumes one whitespace after it, as CSS Syntax requires. The original Silk keeps that space in unquoted names, so it reads `Br\61 nd` as `Bra nd` where this port reads `Brand`.

The original Silk's `parse(css, base)` stores resolved sources. The same values are available on demand: `source.resolvedUrl(allocator, base)` unescapes a `url()` and resolves it against `base`, keeping it as written when either does not parse, and `rule.resolvedUrl(allocator, base)` does the same for the first loadable source. `source.formatName(allocator)` and `source.techName(allocator)` return the unescaped hints in lowercase, joined with commas.

## Fetch a remote stylesheet

Import [`webfonts.fetch`](fetch.silk) and supply an implementation of `fetch.Http`. Its `get` method receives the encoded URL, User-Agent, Accept header and a 32 MiB response limit. It writes the body and the final URL after redirects into the provided buffers and returns the HTTP status. The helper also checks the size and rejects non-2xx statuses.

`fetch.stylesheet(allocator, client, url)` returns a sheet owning its body and effective URL. Iterate `sheet.rules()` while the sheet is alive. Resolve the first supported source with `fetch.resolve(allocator, &rule, sheet.finalUrl.asStr())` or load and decode it with `fetch.face(allocator, client, &rule, sheet.finalUrl.asStr())`. Use `fetch.font(allocator, client, url)` for a known URL. The [fixture client](fetch_tests.silk) exercises a redirect, source resolution, WOFF2 decoding and HTTP errors offline.

### Native hosts

[`webfonts.native_tls`](native_tls.silk) provides the client the original Silk hosts get from `NativeHttp`. Link the program with `-lssl -lcrypto` (OpenSSL 3).

```silk
import webfonts.native_tls as tls
import webfonts.fetch
import std.collections.bytes { ByteBuf }
import std.mem.allocator { AllocRef }

fn inter(a: AllocRef) -> Result<ByteBuf, fetch.FetchError> {
  var client = try tls.fromEnvironment(a)
  var sheet = try fetch.stylesheet(a, &mut client, "https://fonts.googleapis.com/css2?family=Inter")
  var rules = sheet.rules()
  var rule = match rules.next() { .Some(r) => r, .None => { return .Err(.Font(.UnsupportedFormat)) } }
  return fetch.face(a, &mut client, &rule, sheet.finalUrl.asStr())
}
```

The client behaves like the original Silk's `NativeHttp.fromEnvironment()`. Requests use HTTP/1.1 with `Accept-Encoding: identity`. Each hop has a 30-second deadline that covers the TLS handshake and the exchange. Name lookup and TCP connect are limited to the same time separately. A TLS stream cannot change its socket limits after the handshake, so on a reused TLS connection one stalled read can outlast the deadline by up to the limit it had when the connection opened. Up to 10 redirects are followed for 301, 302, 303, 307 and 308, also to another origin. A redirect from HTTPS to HTTP, to another scheme or to a URL with credentials fails. The final URL is reported for resolving stylesheet sources. The 32 MiB limit applies while the body is read, with or without `Content-Length` and for chunked bodies. A direct connection stays open after a reusable response, one for each of up to 8 origins. A request on an idle connection that the server has closed is retried once on a new connection.

`SSL_CERT_FILE` selects the trusted PEM bundle, relative to the working directory. An empty value fails with `FetchError.Tls`. Without it, OpenSSL's default trust paths apply. HTTPS requests go through the first of `HTTPS_PROXY`, `https_proxy`, `ALL_PROXY` and `all_proxy` that is set, using a `CONNECT` tunnel. Plain HTTP requests go through `HTTP_PROXY`, `http_proxy`, `ALL_PROXY` or `all_proxy` with the absolute URL. Only `http://` proxies are supported. A URL without a scheme is read as `http://`, and credentials in it are sent as Basic `Proxy-Authorization`. `NO_PROXY` or `no_proxy` lists hosts reached directly: an entry matches the host and its subdomains, ports are ignored and `*` matches every host. As in the original Silk, connections through a proxy are not reused. `tls.client(allocator)` reads no environment variables.

Transport failures are `FetchError` values with the original Silk's `HttpErrorKind` meaning: `InvalidUrl`, `Connect`, `Tls`, `Timeout`, `Protocol`, `TooLarge` and `Redirect`. A non-2xx final status is `Status(code)`. `client.inner.lastError` keeps the underlying `std.http.HttpError` and `client.inner.refused` tells why a redirect was refused.

[`webfonts.native_http`](native_http.silk) holds this logic without OpenSSL. `NativeHttp<T>` takes the function that turns a connected socket into a stream, so plain-only programs can use `NativeHttp<Plain>.new(allocator, native_http.plainOnly)`.

`silkui/window_loader.silk` takes an optional `&mut dyn fetch.Http` in `Loader.http`. A native host that links OpenSSL adopts this client by creating it once with `tls.fromEnvironment(allocator)` and setting `loader.http = .Some(&mut client)`. The loader then gets real HTTP and HTTPS loads, the final URL after redirects and the 32 MiB limit. Hosts without OpenSSL can pass a `NativeHttp<Plain>` for `http://` URLs only.

## Verification

```sh
silk task check webfonts both
silk task optimized webfonts both
silk task bench webfonts both
```

The tests include the HTTPS client, so they link OpenSSL 3. The check task passes `-l:libssl.so.3 -l:libcrypto.so.3` on Linux, which needs only the runtime libraries and no headers or development package, and `-lssl -lcrypto` elsewhere. To build the tests by hand:

```sh
silk --root . -o build/webfonts-tests webfonts/tests.silk -lssl -lcrypto && build/webfonts-tests
```

[Tests](tests.silk) run a loopback HTTP server for the native client: every redirect status, a cross-origin redirect between two ports, the redirect limit, a refused HTTPS to HTTP redirect, oversized bodies with and without `Content-Length` and chunked, a chunked body, a 404, the deadline, connection reuse, both kinds of proxy and `NO_PROXY`, and a stylesheet whose relative source resolves against the URL after a redirect. HTTPS in these tests is plain TCP from a test stream function. [The TLS test](native_tls_tests.silk) uses a test certificate authority from `fixtures/tls` for a trusted and an untrusted handshake, connection reuse, a refused downgrade and `SSL_CERT_FILE`. The other tests compare individual tables to the original TTF and OTF, verify the sfnt checksum, rewrap and decode stored tables, and shape text. The transformed WOFF2 fixtures are compared byte for byte with the original Silk’s output. Tests also cover a two-face collection, compact directory integers, invalid directory ranges, stream corruption, bad checksums, target capacity and stylesheet selection. [The benchmark](bench.silk) measures 128 Roboto Flex decodes into reused storage, including decompression and sfnt checksums. File loading and whole-output Adler-32 fingerprints are outside the timed interval.

## Fixtures

The fonts and stylesheet under `fixtures/` are unchanged from [the original Silk font-web tests](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/web/tests).

- Noto Sans Regular and Bold, copyright 2015 Google Inc., is distributed under the [SIL Open Font License 1.1](fixtures/Noto-LICENSE-OFL.txt).
- Roboto Flex, copyright 2017 The Roboto Flex Project Authors, is distributed under the [SIL Open Font License 1.1](fixtures/RobotoFlex-LICENSE-OFL.txt).
- The three-glyph CFF sample was built by the source project's fontTools fixture generator.
- `tls/` holds a test certificate authority and a `localhost` and `127.0.0.1` server certificate with its key, made for the TLS test and valid until 2126.
- `inter.css` is the Google Fonts stylesheet snapshot used by the original Silk. Its 14 subsets exercise rule parsing and Unicode coverage. The tests read the local file and never fetch the linked fonts.

The WOFF2 files and decoded references come from the same upstream font-web fixtures. Inter 400, Copyright 2020 The Inter Project Authors, is also under the SIL Open Font License 1.1.

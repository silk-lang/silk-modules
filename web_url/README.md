# Web URLs

This package shares the WHATWG parser between [SVG](../svg/url.silk) and
[SilkJS](../silkjs_url/). It has no JavaScript, network or filesystem
dependency. The owned URL and resource operations follow
[the SVG implementation](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/svg/modules/src/url.silk).

Add `web_url = { path = "../web_url" }` to the consumer's dependencies.
Use `import web_url { Url, UrlError, percentDecode }`. Parse with
`Url.parseAbsolute(a, source)` and resolve with `base.resolve(a, reference)`.
Read the serialized URL with `bytes()`. The component accessors borrow
slices of the same serialization. An empty query or fragment remains
distinct from an absent one. Use `withoutFragment()` for a resource key.

`Url.fromFilePath(a, path)` accepts absolute byte paths without NULs or dot
segments. It escapes literal percent signs, backslashes and non-UTF-8 bytes.
`decodedPath(a)` and `decodedFragment(a)` preserve malformed triplets.
`percentDecode(a, input)` enforces strict resource escaping. The caller
controls which resolved resources may be opened.

Resource parsing caps input at 16 MiB and serialized output at 48 MiB.
Non-ASCII domains use Unicode 18 nontransitional UTS #46. The converter
checks resource budgets before normalization and Punycode processing.
The standard library also limits each label to 4,096 scalars and the
mapped domain to 16,384 bytes. A limit error can therefore occur sooner
than in the original SVG code on unusually long labels.

Run `silk task optimized svg both` from the repository root for the
[URL](../svg/url_tests.silk) and [IDNA](../svg/url_idna_tests.silk) vectors.
The [SilkJS tests](../silkjs_url/README.md#verification) exercise the shared
parser through its JavaScript API.

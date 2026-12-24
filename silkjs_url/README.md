# URL and query strings

The package exposes `URL` and `URLSearchParams` through the SilkJS core
prelude. CommonJS and ES modules can use `node:url`, `url`,
`node:querystring` and `querystring`. The [shared parser](../web_url/) uses the standard
library's IDNA tables, IP address and percent codecs. It resolves relative
references directly against parsed base components and uses separate
escaping rules for paths, credentials, queries and fragments.

Each realm retains one recent parse result. A URL receives its own writable
copy, including its own lazily created parameter list. Inputs with passwords
and inputs exceeding 8,192 characters including the base bypass this cache.
The native form parser splits and decodes all entries in one call, preserving
order and duplicate keys. `searchParams` stays linked when a URL's search or
href changes.

The [Blob provider](../silkjs_blob/) installs `URL.createObjectURL` and
`URL.revokeObjectURL` alongside `node:buffer` resolution.

Filesystem operations accept file URL objects, including promise and callback
forms. Path conversion and module metadata share the engine's path escaping
rules. The file operation still passes through mount and capability checks.

## Verification

Run both backends against Node 24 from this directory. The local tests include
Unicode host names, shorthand IPv4, IPv6, percent escapes, relative references,
setters, cache isolation, query strings, file URL I/O and ES module metadata.

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && silk build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 check.py ../silkjs_runtime/.silk-cache/out/silkjs
  python3 wpt.py ../silkjs_runtime/.silk-cache/out/silkjs
done
```

`wpt.py` downloads two checksum-pinned Web Platform Test fixtures from
[Node's sources](https://github.com/nodejs/node/tree/e63cab040c09d43ceef8cb35508c40044614e906/test/fixtures/wpt/url/resources).
Use `--resources PATH` to supply the same files offline. The comparison uses
Node's actual behavior for each input. Both backends matched Node 24.22.3 for
893 constructor and 278 setter cases, plus 72 local records.

After editing `bootstrap.silk`, refresh and verify both
[runtime images](../silkjs_runtime/README.md#startup-and-measurements).

## Measurements

Run `python3 bench.py path/to/old/silkjs path/to/new/silkjs` to compare
matching results across builds. The table reports median process CPU time
in milliseconds over seven rounds of 8,000 iterations each, including startup,
on one Linux x86-64 core. Both builds used `-O3 --cfg allocChecks`. The
baseline is the initial Silk URL port using the generic URI resolver.

| Workload | Direct baseline | Direct | LLVM baseline | LLVM |
| --- | ---: | ---: | ---: | ---: |
| Same relative URL | 127.13 | 61.67 | 86.30 | 45.17 |
| Changing relative URL | 162.13 | 129.40 | 108.37 | 92.58 |
| Eight rotating relative URLs | 117.60 | 114.28 | 89.57 | 83.82 |
| Changing absolute URL | 141.18 | 110.89 | 94.27 | 82.76 |
| Same relative URL and search lookup | 288.94 | 124.62 | 222.54 | 90.49 |
| Standalone form parsing and lookup | 207.79 | 69.59 | 143.03 | 71.65 |

Full WHATWG conformance, Windows drive and UNC edge cases, URLPattern,
and exact legacy Url formatting remain open.
File I/O tests target POSIX hosts.

# URL and query strings

The package exposes `URL` and `URLSearchParams` through the SilkJS core
prelude. CommonJS and ES modules can use `node:url`, `url`,
`node:querystring` and `querystring`. No network service or C library is
required. The host uses Vel's URI resolver, Unicode IDNA tables and form
codec. ASCII names without punycode labels skip Unicode normalization.

`searchParams` stays linked when a URL's search string or href changes.
Search parameters retain order and duplicate keys. Filesystem operations
accept file URL objects, including promise and callback forms. Path
conversion and module metadata share the engine's path escaping rules.
The file operation still passes through the runtime's mount and capability
checks.

Run both backends against Node 24 from this directory. The tests include
Unicode host names, percent escapes, a nonzero-offset base path, relative
references, modified search parameters, file URL I/O and ES module metadata.

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && vel build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 check.py ../silkjs_runtime/.vel-cache/out/silkjs
done
```

After editing `bootstrap.vel`, refresh and verify both
[runtime images](../silkjs_runtime/README.md#startup-and-measurements).

The URL parser implements common hierarchical references and opaque schemes.
Full WHATWG conformance, IPv4 shorthand, Windows drive and UNC edge cases,
URLPattern, object URL registration and exact legacy Url formatting remain
open. File I/O tests target POSIX hosts.

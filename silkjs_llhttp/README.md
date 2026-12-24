# SilkJS HTTP parser

Run `silk run` here for the embedded JavaScript checks. The package builds
llhttp 9.4.3 from the [pinned Node dependency](vendor/source.json). Its
[license](vendor/LICENSE) and C sources are included. The adapter exposes
parser callbacks without relying on C struct offsets in Silk. The
[build target](tasks.silk) compiles the original API through `api.c`
only once.

Create one `HttpParser.make(a)` per VM and register it using
`vm.runWith(HOST, &mut parser)`. The host named `__http` implements
operations 0 through 11 from the SilkJS parser interface, including pause,
resume, upgrade, header limits and access to the active input. Inputs
accept strings, byte arrays and VM buffer views. Body chunks use JS byte
arrays. Each execution keeps stable input storage across callbacks and
defers deletion of an active parser until the callback unwinds.

Tests cover split frames, trailers, pipelining, empty fields, parser errors,
reentrant callbacks and cleanup. The [combined CLI](../silkjs_native/)
also tests callbacks calling another native service. Socket management
and Node's high-level request and response objects remain separate work.

Use `silk run --target portable` for the same checks against the
[Silk HTTP/1 implementation](../silkjs_http/). The `bench` and `bench-silk`
targets exercise both implementations on the same 500,000-message stream.

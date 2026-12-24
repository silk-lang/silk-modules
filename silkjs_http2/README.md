# SilkJS HTTP/2 memory sessions

On Linux run `sh prepare.sh` here, then `silk run`. The build verifies the
nghttp2 1.66.0 archive checksum, builds the static library with the upstream
feature flags and copies its license to `../build/nghttp2-license.txt`.
Other executables need the link flag from [tasks.silk](tasks.silk).

The Silk [session](session.silk) accepts commands with explicit byte spans.
The [shared JavaScript host](../silkjs_h2/host.silk) maps integer handles to sessions for one VM.
Register `Http2.make(a)` under `HOST` or use the [native CLI](../silkjs_native/).
Session ownership ends at `release` or provider destruction. The native
callbacks enqueue events. JavaScript retrieves them via `poll` after
nghttp2 returns. Event records begin with six little-endian 32-bit words
for kind, stream, flags, two event-specific values and payload length.
`send` returns wire bytes for transport to the peer's `recv`.

[Tests](../silkjs_h2/cases.silk) exchange prefaces, settings, requests, bodies, trailers,
responses and control frames between peers. They check memory limits,
invalid settings and 600 queued writes spanning multiple DATA frames.
Queues compact their consumed prefixes even if a connection never drains
completely. This package provides the in-memory protocol layer. TLS, socket
scheduling, Node's stream wrappers and cross-platform ABI validation remain.

Use `silk run --target cross` to test fragmented transfers in both directions
against the [Silk implementation](../silkjs_h2/). Both providers share VM
argument handling, session lifetime and JavaScript tests.

## Node HTTP/2

The [native runtime adapter](../silkjs_runtime/builtins/h2.silk) loads on
first use. It connects these sessions to TCP or ALPN-negotiated TLS,
tracks outstanding settings and pings, and dispatches stream, trailer,
push, GOAWAY and extension records after each native call returns. The
optional third argument to `send` and `poll` transfers the output allocation
to an ArrayBuffer owner. The original two-argument host API still returns
a byte array.

From `silkjs_runtime`, run
`sh http2_tests.sh .silk-cache/out/silkjs-native ../../modules/silkjs/modules/runtime/tests`
to exercise a local compatibility server, 7 control cases, 13 resource
cases and a Node peer. The upstream tests use Node 24 and OpenSSL.
Omit the directory for the local test only.

The compatibility request and response interfaces cover ordinary
header, body and trailer operations. File descriptor responses, full
file serving, stream prioritization, the HTTP/1.1 fallback on secure
servers and complete per-stream timeout semantics remain incomplete.

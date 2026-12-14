# SilkJS HTTP/2 memory sessions

On Linux run `sh prepare.sh` here, then `vel run`. The build verifies the
nghttp2 1.66.0 archive checksum, builds the static library with the upstream
feature flags and copies its license to `../build/nghttp2-license.txt`.
Other executables need the link flag from [tasks.vel](tasks.vel).

The Vel [session](session.vel) accepts commands with explicit byte spans.
The [shared JavaScript host](../silkjs_h2/host.vel) maps integer handles to sessions for one VM.
Register `Http2.make(a)` under `HOST` or use the [native CLI](../silkjs_native/).
Session ownership ends at `release` or provider destruction. The native
callbacks enqueue events. JavaScript retrieves them via `poll` after
nghttp2 returns. Event records begin with six little-endian 32-bit words
for kind, stream, flags, two event-specific values and payload length.
`send` returns wire bytes for transport to the peer's `recv`.

[Tests](../silkjs_h2/cases.vel) exchange prefaces, settings, requests, bodies, trailers,
responses and control frames between peers. They check memory limits,
invalid settings and 600 queued writes spanning multiple DATA frames.
Queues compact their consumed prefixes even if a connection never drains
completely. This package provides the in-memory protocol layer. TLS, socket
scheduling, Node's stream wrappers and cross-platform ABI validation remain.

Use `vel run --target cross` to test fragmented transfers in both directions
against the [Vel implementation](../silkjs_h2/). Both providers share VM
argument handling, session lifetime and JavaScript tests.

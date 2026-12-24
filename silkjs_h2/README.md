# HTTP/2 memory sessions in Silk

The `silkjs-silk` runtime registers `__http2` alongside the Silk HTTP/1 and
crypto providers. This package needs no nghttp2 archive. It implements
the [session command and event protocol](../silkjs_http2/README.md) using
Silk's HTTP/2 frames, header checks and HPACK encoder and decoder.
The [host](host.silk) manages session ownership and converts VM arguments
for both implementations.

The client sends its preface separately. Each subsequent pull returns
one frame. Inbound data can arrive in arbitrary fragments. Complete
input spans go directly to the decoder and partial records are retained
until the next receive. Stream and connection windows gate outbound
DATA independently. Multiple writes can share a frame, and completions
retain their original boundaries.

Run these from the checkout root with the accompanying compiler on PATH.

```sh
(cd silkjs_h2 && silk run --backend=direct -O3 --cfg allocChecks)
(cd silkjs_runtime && silk build --target silkjs-silk)
silkjs_runtime/.silk-cache/out/silkjs-silk -p '__http2()'
sh silkjs_http2/prepare.sh
(cd silkjs_http2 && silk run --target tests --backend=llvm -O3 --cfg allocChecks)
(cd silkjs_http2 && silk run --target cross --backend=llvm -O3 --cfg allocChecks)
```

[Seven VM cases](cases.silk) exercise the same API on both providers.
The [interoperability test](../silkjs_http2/cross.silk) runs both client
and server roles against nghttp2 1.66.0. It splits the preface and frame
headers, sends 150,000 deterministic bytes through multiple window
updates, checks the HPACK table accounting, then verifies a 204 response
and stream closure.

The raw API is for an embedding host. The Node HTTP/2 server, socket
and TLS integration remain open. The Silk session does not yet reproduce
all nghttp2 behavior for invalid frames, settings acknowledgment timing,
header limits, padding, priority scheduling, reset throttling or native
memory accounting. Treat a failed receive as terminal and release the
session. No wire throughput comparison has been established.

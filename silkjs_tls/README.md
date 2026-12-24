# SilkJS TLS

This port implements the in-memory TLS operations from [silkjs-runtime-silktls at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/silktls). See [the upstream license](../silkjs_runtime/LICENSE.silkjs). The [Silk provider](lib.silk) uses the existing [pinned OpenSSL 3.5.4 bindings](../silkjs_openssl/) and [memory BIOs](engine.silk). Upstream's library-free the original Silk TLS engine has no direct Silk equivalent. Silk's standard TLS module uses OpenSSL and requires a connected socket.

## Build and test

Run from the repository root with Silk on PATH. The pair tests use the openssl command to create temporary certificates. They open no sockets and need no system trust store for the peers.

~~~sh
python3 silkjs_native/prepare.py openssl
(cd silkjs_tls && silk run)
sh silkjs_tls/tests.sh
~~~

[tests.sh](tests.sh) checks both backends at -O0 and -O3 with allocation checks, a local RSA certificate, TLS 1.2 and 1.3, server name verification, ALPN, traffic in both directions, shutdown and handle cleanup. The [native CLI suite](../silkjs_runtime/native_tests.sh) compares [the context diagnostics](context.mjs) adapted from tls-contracts-smoke.cjs against Node. It drives [a second pair](pair.cjs) with mutual certificate authentication, EC keys, fragmented records and the Buffer API. Run that suite after the [full native setup](../silkjs_native/).

## Usage and limits

The optional silkjs-native CLI registers the [JS builtin](bootstrap.silk) for tls and node:tls. It supplies createSecureContext, getCiphers, convertALPNProtocols, TLS version defaults and a Silk extension named MemorySession. A context accepts a PEM chain, key and passphrase, CA certificates, CRLs, version bounds, cipher suites, groups, signature algorithms, session IDs, 48-byte ticket keys, DH parameters and ALPN.

Use a separate session for each endpoint. Set isServer on one endpoint, and an ASCII DNS name or numeric IP address as servername on the other. Call handshake and exchange the bytes returned by drain through the opposite session's feed until both handshakes complete. A successful session can read and write up to 16 KiB per call. Check the returned byte count and drain the output before retrying. Call shutdown and forward the final records before close. Close sessions and contexts explicitly. The provider also frees live handles on drop. A context becomes immutable when the first session is created.

The low-level host uses the upstream operation names for context and session creation, PEM material, protocol configuration, feed, drain, handshake, read, write, verification, certificate DER, negotiated metadata, shutdown and release. A third argument can supply an uninitialized ArrayBuffer object to receive the bytes directly. Without a destination the host returns an array of bytes.

By default the client checks the certificate chain and the destination name. An explicit `rejectUnauthorized: false` on a session allows the handshake to complete despite certificate errors and exposes those errors via `authorized` and `authorizationError`. HTTPS keeps those sessions in a separate connection pool. Numeric hosts use IP subject alternative names, and only DNS server names are sent as SNI. The combined host exposes [socket-backed TLS and HTTPS](../silkjs_runtime/builtins/secure.silk) through the same memory sessions. The transport also supports [WebSocket](../silkjs_runtime/builtins/websocket.silk) clients over plain and authenticated sockets. Run the upstream `web-boundaries-smoke.cjs` with Node 24 and the native executable path to exercise the client against temporary HTTP and HTTPS peers.

The socket API shares the server context across accepted connections. It exposes X.509 peer and local certificates, negotiated algorithms, session serialization and resumption, OpenSSL tracing and TLS 1.2 renegotiation. Only socket sessions opt in to renegotiation. Servers enforce the Node sliding count limit and support `disableRenegotiation()`. The [network suite](../silkjs_runtime/network_tests.sh) runs the fourteen upstream TLS contract scenarios, certificate checks and 34 HTTP, HTTPS and WebSocket peer cases when given the upstream tests directory.

Deferred verification, custom trust callbacks, client hello routing, ticket callbacks, PSK, native TLS context PKCS #12 loading, OCSP and key logging remain outside this port. Unknown or unsupported host operations raise errors. The transport exposes a subset of Node's socket and server methods.

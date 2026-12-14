# SilkJS OpenSSL provider

Run `python3 silkjs_native/prepare.py openssl` at the repository root,
then `vel run` here. See [native prerequisites](../silkjs_native/) and
[task link flags](tasks.vel). The smoke test checks the exact OpenSSL 3.5.4
version and creates and frees a TLS context.

The [raw ABI](sys.vel) covers the pinned OpenSSL, provider, X.509 and TLS
declarations. The [host](lib.vel) implements a smaller synchronous subset
of the SilkJS `__crypto` protocol. It accepts strings, JS byte arrays,
ArrayBuffers and views and owns digest and HMAC handles until finalization,
explicit close or provider destruction. When a destination object is
supplied, the host transfers its result buffer directly to the VM.
The raw binding still requires the caller to uphold C lifetimes.

The [native CLI](../silkjs_runtime/native.vel) registers the [Node
builtin](bootstrap.vel) for both `require('crypto')` and imports from
`node:crypto`. The [comparison test](../silkjs_runtime/native_tests.sh)
runs streaming and one-shot digests, SHAKE, copying partial hashes, HMAC,
PBKDF2, HKDF, scrypt, timing-safe equality and random byte callbacks against
Node 24. Random generation is synchronous with callback delivery on the
next tick. Native workers, a complete cipher and key API, high-level
certificate and TLS operations and Node error compatibility remain open.

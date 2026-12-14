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
builtin](../silkjs_crypto/bootstrap.vel) for both `require('crypto')` and imports from
`node:crypto`. The [comparison test](../silkjs_runtime/native_tests.sh)
runs streaming and one-shot digests, SHAKE, copying partial hashes, HMAC,
PBKDF2, HKDF, scrypt, timing-safe equality and random byte callbacks against
Node 24. Random generation is synchronous with callback delivery on the
next tick.

The native CLI loads the [certificate API](../silkjs_runtime/builtins/certificates.vel)
on first access. It supports X.509 inspection, identity checks, signature
verification, SPKAC and PKCS #12 import. The [OpenSSL operations](certificates.vel)
keep parsing, verification and key checks independent of the public, mutable
JavaScript buffers. The caller owns JS certificate and key objects, and the
provider releases temporary native objects at the end of each operation.
Keys support unencrypted SPKI and PKCS #8 export and RSA JWK export.
The full KeyObject, cipher and WebCrypto APIs and exact error messages remain
open.

Run the [network suite](../silkjs_runtime/network_tests.sh) with a native
executable and the upstream runtime tests directory for the OpenSSL-generated
RSA and EC chains, certificate bundles and TLS peer tests.

# SilkJS OpenSSL provider

Run `python3 silkjs_native/prepare.py openssl` at the repository root,
then `silk run` here. See [native prerequisites](../silkjs_native/) and
[task link flags](tasks.silk). The smoke test checks the exact OpenSSL 3.5.4
version and creates and frees a TLS context.

The [raw ABI](sys.silk) covers the pinned OpenSSL, provider, X.509 and TLS
declarations. The [host](lib.silk) implements a synchronous subset
of the SilkJS `__crypto` protocol. It accepts strings, JS byte arrays,
ArrayBuffers and views and owns digest and HMAC handles until finalization,
explicit close or provider destruction. When a destination object is
supplied, the host transfers its result buffer directly to the VM.
The raw binding still requires the caller to uphold C lifetimes.

The [native CLI](../silkjs_runtime/native.silk) registers the [Node
builtin](../silkjs_crypto/bootstrap.silk) for both `require('crypto')` and imports from
`node:crypto`. The [comparison test](../silkjs_runtime/native_tests.sh)
runs streaming and one-shot digests, SHAKE, copying partial hashes, HMAC,
PBKDF2, HKDF, scrypt, timing-safe equality and random byte callbacks against
Node 24. Random generation is synchronous with callback delivery on the
next tick.

The native CLI loads the [certificate API](../silkjs_runtime/builtins/certificates.silk)
on first access. It supports X.509 inspection, identity checks, signature
verification, SPKAC and PKCS #12 import. The [OpenSSL operations](certificates.silk)
keep parsing, verification and key checks independent of the public, mutable
JavaScript buffers. The caller owns JS certificate and key objects, and the
provider releases temporary native objects at the end of each operation.
The [provider operations](providers.silk) include key generation, signature
verification, RSA encryption, ML-KEM, ML-DSA, Argon2, KMAC and cSHAKE.
MACs and [ciphers](ciphers.silk) stream through per-VM OpenSSL contexts.
The host releases these contexts on finalization, close or VM teardown.
WebCrypto keys retain their usages and extractability when cloned or sent
to another worker. The receiving realm reconstructs keys from internal
records without calling replaceable JS export methods.

Set `SILKJS_RUNTIME_TESTS` to the upstream runtime tests directory when
running `sh silkjs_runtime/native_tests.sh` to include the public, provider,
PQC encoding, modern WebCrypto and key-clone suites. Use Node 24 as the
reference executable. The complete Node algorithm and encoding matrix and
exact exception messages are still being compared.

Run the [network suite](../silkjs_runtime/network_tests.sh) with a native
executable and the upstream runtime tests directory for the OpenSSL-generated
RSA and EC chains, certificate bundles and TLS peer tests.

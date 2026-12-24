# SilkJS crypto in Silk

This package implements the hash, MAC, random byte and key derivation
operations used by the shared [Node adapter](bootstrap.silk). Each VM has
its own handle table. Copying a hash duplicates its running state without
storing or replaying the input. The [OpenSSL provider](../silkjs_openssl/)
uses the same JavaScript adapter and a separate native implementation.

Run from the checkout root with Silk and Node 24 on PATH.

```sh
(cd silkjs_crypto && silk run --backend=direct -O3 --cfg allocChecks)
(cd silkjs_runtime && silk build --target silkjs-silk --backend=llvm -O3)
silkjs_runtime/.silk-cache/out/silkjs-silk -p "require('crypto').hash('sha256','abc')"
sh silkjs_crypto/differential.sh ../modules llvm -O3
```

The differential test runs the first 227 records of the pinned
`crypto-cases.cjs` through Node and SilkJS. They cover digests, HMAC,
PBKDF2, HKDF, scrypt and invalid inputs. After preparing the
[native dependencies](../silkjs_native/), append `silkjs-native` to
compare against the OpenSSL provider too.

Most primitives come from Silk's standard library. The compatibility
implementations of SM3, RIPEMD-160 and scrypt use code adapted from
[the original Silk](https://github.com/silk-lang/silk) under the [the original Silk license](LICENSE-silk).
Legacy digest support exists for compatibility. This implementation
has no independent cryptographic audit, constant-time validation or
guarantee of erasure. Derivation runs synchronously. Asynchronous worker
dispatch, cipher operations, key management and Web Crypto remain open.

# D-Bus for Silk

Independent package adapted from [the original Silk D-Bus](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/dbus). A neighboring package can add `dbus = { path = "../dbus" }` under `[dependencies]` and import `dbus`.

## Messages

* [Writer and Reader](wire.silk) implement aligned scalars, arrays, structs, dictionaries, variants and signatures. Use `float64` for the D-Bus double type. Write little endian and read either byte order. `skip` and `skipAll` traverse signatures with bounded nesting and a constant-time skip for fixed-width numeric arrays. Strings must be UTF-8 with a single trailing NUL. The writer adds this terminator.
* [Message](message.silk) borrows text and payloads. Keep the writer passed to `setBody` or `errorReply` alive and unchanged through encoding. `encodeInto` reuses a writer and `encode` returns an owned byte buffer. `decode` borrows from its input and returns `None` for a partial frame. Consume only the reported frame length. Use `reader()` to read individual body values or `validateBody()` to check the whole payload.

## Local connection

[Bus.connect](connection.silk) tries Unix socket entries in order, authenticates the effective user with EXTERNAL and sends Hello. Use `deadlineAfterMs` for an absolute monotonic deadline or `.None` for unlimited waits. [The live example](smoke.silk) lists names and verifies reply ordering.

`send`, `flush` and `pump` never wait. Poll `rawDescriptor()` for reads and for writes when `hasPendingOutput()` is true. Each pump reads at most 64 blocks of 16 KiB for UI fairness. With edge-triggered readiness, repeat while the pump reports progress. Drain packets with `take()`. Blocking `call` leaves unrelated packets queued. `Packet.message()` borrows from the packet. Socket closure and timeout are distinct errors.

Linux filesystem and abstract addresses were tested. Darwin support is unverified. TCP, file descriptor passing and forwarding unconverted big-endian payloads are unsupported. The [Linux accessibility service](../accesskit/unix/README.md) uses this transport for AT-SPI publication.

## Verification

Run the following here, then repeat with `--backend=llvm`.

```sh
silk run --target tests --backend=direct --cfg allocChecks -O3
dbus-run-session -- silk run --target smoke --backend=direct --cfg allocChecks -O3
silk run --target bench --backend=direct -O3
```

[Tests](tests.silk) adapt the three upstream wire, message and address suites. Additional cases cover every prefix of a frame, concatenated frames, malformed wire values, nesting limits, big-endian values and dictionaries. The private daemon test exercises 160 queued replies, an interleaved blocking call, a signal, an error reply and an expired deadline.

The benchmark measures a 161-byte GetNameOwner encode, decode and body read with reused storage, one warmup and the median of nine 10,000-iteration batches. On this shared Linux workspace at `-O3` the self-hosted compiler produced 3,354 ns per round trip with direct and 1,824 ns with LLVM. These are local baselines excluding socket I/O. There is no comparable original Silk measurement yet.

# Pinned SQLite build

This optional build uses the same SQLite 3.54.1 archive, SHA-256 digest,
20 feature definitions, native translation unit and C shim as
`modules/lib/sqlite`. The default SQLite package keeps its system linkage.

```sh
python3 sqlite/pinned/prepare.py
python3 sqlite/pinned/prepare.py --check
```

The first command uses curl, Python 3, a C compiler and ar. Set `CC` and
`AR` to choose tools. A previously downloaded matching archive in
`build/native/` is reused after digest verification. Both object files
are compiled in a temporary directory, then installed atomically as
`build/native/libvel_sqlite.a`. For your own targets use the archive in
place of the SQLite shared library and link `-lm -lpthread -ldl`. See
[the standalone test project](tasks.vel) for an example.

The check verifies the SQLite version, native shim, compile options,
FTS5, median and math functions. It also runs the SQLite and CRDT store
tests against this archive on both Vel backends. Linux is the validation
host. Apple SDK and Windows import-library packaging remain unverified.

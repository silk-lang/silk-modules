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
`build/native/libsilk_sqlite.a`. For your own targets use the archive in
place of the SQLite shared library and link `-lm -lpthread -ldl`. See
[the standalone test project](tasks.silk) for an example.

The check verifies the SQLite version, native shim, all 20 compile options,
JSON, FTS5, median and math functions. [Raw API checks](sys_tests.silk)
exercise tracing, FTS3/4, geopoly, dbstat, percentile, column metadata,
session changesets, serialization, backups, missing extension diagnostics,
length-aware binding and direct row reads. The script runs SQLite and CRDT store
tests against this archive on both Silk backends. Linux is the native validation
host. Use the platform checks below to verify other target environments.

## Windows SDK

Run the same two preparation commands from an x64 Visual Studio developer
shell with LLVM and the Windows SDK installed. The script uses `clang.exe`
and `llvm-lib.exe`, reads `INCLUDE` and `LIB`, and stages `silksqlite.lib`,
`kernel32.lib`, `ucrt.lib` and `vcruntime.lib` in `build/native/windows`.
Set `CC` and `AR` for alternative paths to those LLVM tools. The Windows
`--check` command links and runs [the platform suite](platform.silk) with
the prepared archive, using Silk's LLVM backend. This covers transactions,
Unicode parameters, the C shim and the optional raw APIs. It does not
require the POSIX temporary-directory and console modules used by the
larger file-backed suites.

## Cross-link checks

On a development machine with Silk and Zig available, build the same
platform suite for another host. Set `SILK`, `SILK_STDLIB` and `ZIG` as
needed to select a compiler, standard library and Zig binary.

```sh
python3 sqlite/pinned/prepare.py --cross-link windows
python3 sqlite/pinned/prepare.py --cross-link macos-x64
python3 sqlite/pinned/prepare.py --cross-link macos-arm64
```

These commands compile the pinned SQLite source and shim, link them
with the target's Silk objects and write `build/native/sqlite-windows.exe`,
`sqlite-macos-x64` or `sqlite-macos-arm64`. The Windows cross-link uses
MinGW's CRT. Run the resulting file on its target platform to verify
execution. Exit status zero means all checks passed.

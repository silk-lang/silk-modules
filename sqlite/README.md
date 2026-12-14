# SQLite

Port of `lib/sqlite/src/{sqlite,sys}.silk`. Uses the platform SQLite 3.37+ shared library. The Vel tasks pass `-l:libsqlite3.so.0` on Linux and `-lsqlite3` on macOS. Add the same flag when compiling a consumer directly. No amalgamation or header files are required.

For local package builds, add `sqlite = { path = "../vel-modules/sqlite" }` under `[dependencies]` in a neighboring project. The [package facade](lib.vel) exports all wrapper types and the raw `sys` namespace. Use `import sqlite { sys }` in a package or `import sqlite.sys` when building directly from the repository root. See the [package example](../sqlite_store/example/) for the target's native link flags.

```vel
import sqlite { Connection, SqliteError }
import std.mem.allocator { AllocRef }

fn demo(a: AllocRef) -> Result<i64, SqliteError> {
  db := try Connection.openMemory(a);
  try db.execute("CREATE TABLE notes(body TEXT)");
  tx := try db.begin(.Immediate);
  insert := try db.prepare("INSERT INTO notes VALUES (?)");
  try insert.bindText(1, "hello");
  changed := try insert.execute();
  try tx.commit();
  return .Ok(changed);
}
```

Connections close on drop. Transactions roll back on drop unless explicitly committed or rolled back. Statements borrow a connection and finalize on drop. Use one transaction guard at a time and leave transaction control to it. `execute` accepts scripts on a connection. `prepare` accepts a single nonempty statement, with only whitespace after it. Use parameters for values. `findParameter(name)` returns an optional index. `parameterIndex(name)` reports `RANGE` when the name is absent.

Parameters are one-based and columns zero-based. Text and blob bindings are copied, including embedded zero bytes. After `step` returns true, use `columnType` to distinguish NULL. Read text and blobs as owned byte buffers that remain valid after stepping. Both conversions return an empty buffer for SQL NULL. `columnText` rejects malformed UTF-8 with `MISMATCH`. At end of rows, `step` keeps returning false until `reset`. `Statement.execute` resets for reuse and returns SQLite's connection change count, appropriate for DML. `SqliteError.code` carries a numeric SQLite result.

## Values and native access

`columnIsNull(i)` checks for SQL NULL. `columnTextBytes(i)`, `columnBlobBytes(i)` and `columnValue(i)` borrow the row without copying it. Keep the statement exclusively borrowed while using the result. Any conversion, step, reset or finalization can invalidate a view. `bindValue(i, value)` copies a borrowed `Value` into another statement. Use `columnOwnedValue(i)` to retain the storage class and payload across statement changes. Pass its `view()` to `bindValue` to rebind it. Both typed readers validate UTF-8 for text values. `columnTextBytes` exposes the underlying bytes without validation. Use `columnNameBytes` for the borrowed column name or `columnName` for an owned copy.

`version()` returns SQLite's version string. `Statement.sql()` exposes the original SQL. `SqliteError` owns the diagnostic captured when SQLite failed, including the extended result code. `message()` borrows that diagnostic or falls back to the generic description for wrapper errors or allocation failures. `Connection.errorMessage()` copies the connection's current diagnostic.

The [raw API](sys.vel) includes SQL functions and window functions, authorizers, tracing, result callbacks, sessions and changesets, backups, serialization, column metadata, limits and extension loading. Use `Connection.handle()` and `Statement.handle()` only in unsafe code. SQLite retains ownership of borrowed handles. Keep callback data alive until SQLite releases it. Availability of optional symbols and compile flags depends on the system SQLite. This port omits Silk's pinned amalgamation, C shim and Windows provisioning. Unlike Silk's independently held statements, Vel statements borrow the connection for their entire lifetime.

[Tests](tests.vel) cover typed row transfer, embedded zeros, SQLite errors, a database backup and a registered scalar function. Run `vel task check sqlite both` and `vel task optimized sqlite both`.

For the upstream SQLite 3.54.1 build and feature flags, see the [optional pinned archive](pinned/README.md).

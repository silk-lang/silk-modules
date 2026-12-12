# SQLite

Port of `lib/sqlite/src/{sqlite,sys}.silk`. Uses the platform SQLite 3.37+ shared library. The Vel tasks pass `-l:libsqlite3.so.0` on Linux and `-lsqlite3` on macOS. Add the same flag when compiling a consumer directly. No amalgamation, build scripts or header files are required.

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

Connections close on drop. Transactions roll back on drop unless explicitly committed or rolled back. Statements borrow a connection and finalize on drop. Use one transaction guard at a time and leave transaction control to it. `execute` accepts scripts on a connection. `prepare` accepts a single nonempty statement, with only whitespace after it. Use parameters for values.

Parameters are one-based and columns zero-based. Text and blob bindings are copied, including embedded zero bytes. After `step` returns true, use `columnType` to distinguish NULL. Read text and blobs as owned byte buffers that remain valid after stepping. At end of rows, `step` keeps returning false until `reset`. `Statement.execute` resets for reuse and returns SQLite's connection change count, appropriate for DML. `SqliteError.code` carries a numeric SQLite result. The raw `sqlite.sys` surface is limited to the calls used here. Extension loading, callbacks and the session extension are outside this port.

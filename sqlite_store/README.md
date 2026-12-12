# CRDT SQLite store

This port uses the indexed tables and statements from [Silk's SQLite store](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/store-sqlite/src/sqlite_store.silk) with the [Vel SQLite binding](../sqlite). Use the same SQLite link flag as that module.

```vel
import crdt.clock { DeltaId }
import sqlite { Connection, SqliteError }
import sqlite_store { SqliteStore }

fn save(db: &Connection, doc: u64, id: DeltaId, bytes: &[u8]) -> Result<bool, SqliteError> {
  store := try SqliteStore.prepare(db);
  return store.putDelta(doc, id, bytes);
}
```

The store borrows a connection and reuses its prepared statements. Prepare once before beginning a transaction. Preparation requests WAL mode and creates the tables and index when missing. The first write for a given document and delta ID wins, including for IDs with the high bit set. Save in causal order. Read by zero-based position with `readDelta`, up to `deltaCount`. A missing row returns `.None`. `putSnapshot` only replaces a snapshot when the new one includes more deltas. The caller supplies encoded bytes and a consistent delta count.

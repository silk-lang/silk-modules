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

## Replay plain text

[sqlite_store.text](text.vel) specializes the Silk store loading algorithm for [crdt_text](../crdt_text/). Use the same ID for the document and its text object. Store each insert or delete packet with a distinct delta ID and write a `Text.encodeVersion` snapshot with the number of entries it covers. `load(alloc, &mut store, doc)` restores that snapshot and applies the remaining packets. It returns an error on inconsistent positions, malformed packets or missing dependencies. Wrap a load in a read transaction if another connection can update the database. See [the replay test](tests.vel).

## Document storage and server

Use [sqlite_store.document](document.vel) with [crdt_sync](../crdt_sync/). Each position contains a complete version-1 document delta. Reserve separate document IDs for plain-text packets and document deltas. `load(alloc, &mut store, documentId, actor)` replays the full log. `save(&mut store, documentId, &doc, saved)` writes committed deltas starting at zero-based index `saved`. Use a transaction and retain the new cursor only after commit. The whole-document snapshot optimization remains unported.

`StoredServer.make(alloc, store)` loads documents on demand, keeps them in memory and commits new deltas before sending a response. Give the server exclusive ownership of these document IDs. The server assumes a trusted local machine and keeps its history indefinitely.

Build and run the [server](server.vel) from the repository root on Linux with the recent standard library. On macOS substitute `-lsqlite3`.

```sh
mkdir -p build
vel --root "$PWD" -O3 -o build/crdt-server sqlite_store/server.vel -l:libsqlite3.so.0
CRDT_SERVER_PORT=7470 CRDT_SERVER_DB=crdt-server.db build/crdt-server
```

These settings are the defaults. The process handles one connection at a time on 127.0.0.1. Clients should close their write side after sending a request. Depending on the OS, immediate restarts may have to wait for closed connections to expire before binding the same port.

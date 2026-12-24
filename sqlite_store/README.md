# CRDT SQLite store

This port uses the indexed tables and statements from [the original Silk's SQLite store](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/modules/store-sqlite/src/sqlite_store.silk) with the [Silk SQLite binding](../sqlite). Use the same SQLite link flag as that module.

## Local package

A neighboring project can depend directly on both packages.

```toml
[dependencies]
sqlite = { path = "../silk-modules/sqlite" }
sqlite_store = { path = "../silk-modules/sqlite_store" }
```

The [example](example/) opens an in-memory database, saves a delta and snapshot in one transaction and checks both after reading them back. Run `silk run --backend=direct` or `silk run --backend=llvm` in `sqlite_store/example`. The [target](example/tasks.silk) supplies the platform link flag.

The standalone store accepts any delta ID with public `lamport` and `actor` fields of type `u64`. The [CRDT adapters](../crdt_sync/) use the same store through the root package's `document` and `storedText` namespaces. The original direct-file paths `sqlite_store.document` and `sqlite_store.text` remain available.

```silk
import crdt.clock { DeltaId }
import sqlite { Connection, SqliteError }
import sqlite_store { SqliteStore }

fn save(db: &Connection, doc: u64, id: DeltaId, bytes: &[u8]) -> Result<bool, SqliteError> {
  var store = try SqliteStore.prepare(db)
  return store.putDelta(doc, id, bytes)
}
```

The store borrows a connection and reuses its prepared statements. Prepare once before beginning a transaction. Preparation requests WAL mode and creates the tables and index when missing. The first write for a given document and delta ID wins, including for IDs with the high bit set. Save in causal order. Positions must stay contiguous from zero. The append cursor and delta count use the indexed highest position, so deleting individual rows outside the store is unsupported. Read by zero-based position with `readDelta`, up to `deltaCount`. A missing row returns `.None`. `putSnapshot` only replaces a snapshot when the new one includes more deltas. The caller supplies encoded bytes and a consistent delta count.

## Replay plain text

[sqlite_store.text](text.silk) specializes the original Silk store loading algorithm for [crdt_text](../crdt_text/). Use the same ID for the document and its text object. Store each insert or delete packet with a distinct delta ID and write a `Text.encodeVersion` snapshot with the number of entries it covers. `load(alloc, &mut store, doc)` restores that snapshot and applies the remaining packets. It returns an error on inconsistent positions, malformed packets or missing dependencies. Wrap a load in a read transaction if another connection can update the database. See [the replay test](tests.silk).

## Document storage and server

Use [sqlite_store.document](document.silk) with [crdt_sync](../crdt_sync/). Each position contains a complete version-1 document delta. Reserve separate document IDs for plain-text packets and document deltas. `load(alloc, &mut store, documentId, actor)` rebuilds the causal graph, restores a compatible snapshot and replays the tail. It falls back to full replay if the snapshot is missing, malformed or inconsistent with the prefix. `save(&mut store, documentId, &doc, saved)` writes committed deltas starting at zero-based index `saved`. For a single document use `saveAtomic(&mut store, documentId, &doc, saved)` to return the cursor after committing the change. A single delta without a new snapshot uses one conditional insert that compares the expected log position under SQLite’s write lock. Larger batches, snapshots and retry verification use an immediate transaction. If managing a transaction directly, use `save` and retain the new cursor only after commit. A retried save verifies any existing rows after the cursor before appending. The cursor must refer to a matching prefix.

Document loading uses one ordered SQLite cursor. It borrows each packet from SQLite until the next step, checks its position and ID against the encoded delta and rejects gaps. It uses a deferred read transaction when the connection is in autocommit mode. Otherwise it reads in the caller's existing transaction.

`document.persist(&mut memoryServer, &mut store)` saves the hosted documents together and updates the in-memory cursors only after commit. A failed statement rolls back the batch. The [tests](tests.silk) cover restart from a temporary database, WAL readers concurrent with a writer, corrupt rows and a deliberately failed snapshot write followed by a retry.
 The same save writes the latest snapshot when its coverage exceeds the cursor. The [shared conformance suite](../crdt_sync/conformance.silk) exercises both SQLite and the memory store.

`StoredServer.make(alloc, store)` loads documents on demand, keeps them in memory and commits new deltas before sending a response. Use `StoredServer.over(alloc, memory, store)` for a preconfigured memory server. Give the server exclusive ownership of these document IDs. The server assumes a trusted local machine and keeps its history indefinitely.

Build and run the [server](server.silk) from the repository root on Linux with the recent standard library. On macOS substitute `-lsqlite3`.

```sh
mkdir -p build
silk --root "$PWD" -O3 -o build/crdt-server sqlite_store/server.silk -l:libsqlite3.so.0
CRDT_SERVER_PORT=7470 CRDT_SERVER_DB=crdt-server.db build/crdt-server
```

These settings are the defaults. The process reserves actor ID 18446744073709551615, matching the original Silk server. The process handles one connection at a time on 127.0.0.1. Clients should close their write side after sending a request. Depending on the OS, immediate restarts may have to wait for closed connections to expire before binding the same port.


Use the [cross-server tests](../crdt/tasks/README.md) to compare
replication behavior and database bytes with an upstream Silk server.

## Replay benchmark

Run `silk task bench sqlite_store both`. The [benchmark](bench.silk) compares the generic row-by-row store loader with the ordered SQLite cursor on the same in-memory database. It creates 4,096 five-byte insert deltas and a snapshot covering 3,900 deltas, alternates replay order, discards the first pair and reports median nanoseconds over 11 measured pairs. Each replay checks the frontier, snapshot, every output byte and checksum 24576. No database files are created.

On Linux x86-64, three runs on logical CPU 2 during other builds favored cursor replay in each pair of medians. The median of those three measurements in milliseconds was 83.3 versus 59.8 for direct and 62.5 versus 47.1 for LLVM, in each case row-by-row followed by cursor. These are local observations under competing workloads. They cover neither disk I/O nor network replication.

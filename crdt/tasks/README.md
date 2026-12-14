# CRDT tasks

[The upstream CRDT task set](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/tasks.silk)
checks six packages, runs four test roots and builds the server and benchmark.
Run the equivalent from this checkout.

```sh
vel task crdt check
vel task crdt test
vel task crdt build
vel task crdt ci
```

From this directory omit `crdt`, for example `vel task ci llvm`. Both entry points
use [the same driver](lib.vel). `ci` runs check, test and build in order and stops
at the first failure. The default runs both direct and LLVM. Append `direct` or
`llvm` to select one. The build writes optimized binaries in
`build/crdt/<backend>/` relative to the repository root.

| Silk package | Vel source | Action after checking |
| --- | --- | --- |
| crdt-btree | [crdt_btree](../../crdt_btree/tests.vel) | Run tests |
| crdt-core | [crdt](../tests.vel) | Run tests |
| crdt-sync | [crdt_sync](../../crdt_sync/tests.vel) | Run tests |
| crdt-store-sqlite | [sqlite_store](../../sqlite_store/tests.vel) | Run tests |
| crdt-server | [server](../../sqlite_store/server.vel) | Build crdt-server |
| crdt-bench | [benchmark](../../crdt_sync/bench.vel) | Build crdt-bench |

The system SQLite library is the default. To use the upstream pinned Linux
configuration, run the [preparation script](../../sqlite/pinned/prepare.py)
first and pass `--pinned` after the backend.

```sh
python3 sqlite/pinned/prepare.py
vel task crdt ci both --pinned
vel task crdt loopback both --pinned
vel task crdt bench both
```

The optional [loopback test](loopback.py) starts each server on a temporary
localhost port, sends a Set operation, restarts on a new port and checks the
exact replay bytes. With both backends selected, direct writes the first
database and LLVM reads it. A second temporary database tests the other
direction. It requires Python 3 and uses no persistent application data.

The optional benchmark checks all six [seeded workloads](../../crdt_sync/README.md)
at the upstream default size of 20,000 characters. Timings depend on system load.

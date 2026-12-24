# CRDT tasks

[The upstream CRDT task set](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/crdt/tasks.silk)
checks six packages, runs four test roots and builds the server and benchmark.
Run the equivalent from this checkout.

```sh
silk task crdt check
silk task crdt test
silk task crdt build
silk task crdt ci
```

From this directory omit `crdt`, for example `silk task ci llvm`. Both entry points
use [the same driver](lib.silk). `ci` runs check, test and build in order and stops
at the first failure. The default runs both direct and LLVM. Append `direct` or
`llvm` to select one. The build writes optimized binaries in
`build/crdt/<backend>/` relative to the repository root.

| Original Silk package | Silk source | Action after checking |
| --- | --- | --- |
| crdt-btree | [crdt_btree](../../crdt_btree/tests.silk) | Run tests |
| crdt-core | [crdt](../tests.silk) | Run tests |
| crdt-sync | [crdt_sync](../../crdt_sync/tests.silk) | Run tests |
| crdt-store-sqlite | [sqlite_store](../../sqlite_store/tests.silk) | Run tests |
| crdt-server | [server](../../sqlite_store/server.silk) | Build crdt-server |
| crdt-bench | [benchmark](../../crdt_sync/bench.silk) | Build crdt-bench |

The system SQLite library is the default. To use the upstream pinned Linux
configuration, run the [preparation script](../../sqlite/pinned/prepare.py)
first and pass `--pinned` after the backend.

```sh
python3 sqlite/pinned/prepare.py
silk task crdt ci both --pinned
silk task crdt loopback both --pinned
silk task crdt bench both
```

## Cross-server tests and CPU measurements

The [loopback test](loopback.py) launches each server on a temporary local
port. Eight simultaneous clients edit the same document. The test retries
a packet, restarts on a second backend and checks replay order. A separate
[client](../../crdt_sync/interop.silk) sends 260 deltas with UTF-8 edits,
marks, embedded data, binary map keys, a 65,537-byte value and concurrent
branches. The test compares SQLite rows and 256-delta snapshot bytes after
each restart sequence. It needs Python 3 and uses temporary databases.

To include the original server, build the pinned upstream checkout in a
sibling directory and supply its executable. On Linux x86-64, run the
following from the Silk modules checkout.

```sh
(cd ../modules && $ORIGINAL_SILK build --package crdt-server --release)
export CRDT_ORIGINAL_SERVER="$PWD/../modules/build/x86_64-unknown-linux-gnu/release/crdt-server"
silk task crdt loopback both --pinned
python3 crdt/tasks/bench_server.py --rounds 7
python3 crdt/tasks/bench_server.py --rounds 7 --shared
```

[The server benchmark](bench_server.py) uses the binaries from the
loopback task. It rotates launch order, discards the first round and
reports median process CPU time per committed edit. Each run starts one
server, processes 128 sequential edits from each of four concurrent
clients on separate documents, then verifies complete replay and row count.
It includes startup and shutdown. It excludes Python client CPU and time
spent waiting for disk or network service. Use `--count` to change the
number of edits per client. Python's POSIX `resource` module is required.

With `--shared`, four actor chains write the same map key in a single
document. Each wave starts from the preceding frontier. The check verifies
that concurrent replies describe a consistent prefix order, a full pull
reproduces that order, and every persisted position holds exactly the
acknowledged packet. Separate-document and shared-document timings measure
different response sizes, so compare implementations within each workload.

The optional benchmark checks all six [seeded workloads](../../crdt_sync/README.md)
at the upstream default size of 20,000 characters. Timings depend on system load.

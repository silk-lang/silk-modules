# Structured cloning and local messaging

This package ports the same-realm path of
[SilkJS web structured cloning](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/ext/web/structured_clone.js)
and its [worker clone logic](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/ext/node/internal/worker/clone.js).
The [runtime](../silkjs_runtime/) embeds the adapter and dispatches its
native operations to [lib.silk](lib.silk).

- A Silk work list and identity map clone ordinary graphs without recursive
  JS calls. Shared references and cycles survive. The general path reads
  enumerable own string properties, invokes getters and tracks identity
  across objects, arrays, maps, sets, supported errors, RegExp, typed
  arrays, DataView, Date, boxed numbers, strings, booleans and BigInts,
  Blob and File.
- Transfer-list validation precedes detachment. A failed getter leaves
  the caller's buffers attached. The VM moves backing bytes into prepared
  buffer objects, detaches old views and retains tracking and fixed-length
  views on resizable buffers. Cloning SharedArrayBuffer creates another
  wrapper over the same VM store. Shared stores cannot be transferred.
- The runtime supplies DOMException, MessageChannel and MessagePort.
  The `node:worker_threads` subset adds synchronous `receiveMessageOnPort`,
  clone and transfer marks, and main-thread metadata. Port transfers keep
  the queue. Delivery uses one immediate per message to yield to other jobs.
  Readable, writable and transform streams can transfer their reader and
  writer locks to a new adapter.

## Verification

Build each CLI in the runtime package. From this directory, use Node 24.22.3
as the reference.

```sh
for backend in direct llvm; do
  (cd ../silkjs_runtime && silk build --target silkjs --backend="$backend" -O3 --cfg allocChecks)
  python3 check.py ../silkjs_runtime/.silk-cache/out/silkjs --upstream --modules ../../modules
done
```

The default check compares 35 local records offline. The optional
`--upstream` flag fetches SHA-256 pinned fixtures from
[Node's test tree](https://github.com/nodejs/node/tree/e63cab040c09d43ceef8cb35508c40044614e906/test).
Use `--fixtures DIR` to supply the six files locally by basename.
The runner selects 107 WPT cases, executes the DOMException and two
worker mark tests, and checks the global fixture excluding two generator
blocks. Local tests use explicit iterators to exercise those transfer lists.
The `--modules` option runs SilkJS's message-port event-loop fairness
and SQLite changeset callback detachment cases. It also checks a nonzero
view offset and detachment inside a SQL filter callback.
The [Blob suite](../silkjs_blob/) tests cloning of memory and file data.
Engine tests check storage ownership and reachability across collection.

## Performance

Run `python3 bench.py --rounds 9 ./direct ./llvm` with optimized CLIs.
The harness checks the graph identity or buffer checksum on every run and
alternates order. Each cell is the median child CPU time in milliseconds
including process startup on Linux x86-64 with `-O3 --cfg allocChecks`.

| Workload | Direct | LLVM |
| --- | ---: | ---: |
| 1,000 cyclic graphs, general path with explicit options | 148.86 | 109.51 |
| 1,000 cyclic graphs, plain data path | 19.72 | 16.51 |
| 128 copies of a 256 KiB buffer | 49.00 | 45.76 |
| 128 transfers of a 256 KiB buffer | 17.17 | 14.02 |

Both graph runs use the same data. Transfer moves a backing store and
detaches the original each time. The copy workload keeps the original
attached, so these timings illustrate the cost of choosing each operation.

## Scope

This package supplies local communication within a VM. The
[native runtime](../silkjs_runtime/workers.silk) adds independent worker
threads and [cross-thread routing](../silkjs_runtime/routing.silk).
Exact ref/unref process lifetime semantics and full EventTarget behavior
remain open. The general clone path
uses the JS call stack. Browser-only
types, FileHandle transfers and additional native transfer hooks remain
open. Web stream adapters cover local reads and writes with limited
backpressure. Rebuild both runtime images after changing the adapter.

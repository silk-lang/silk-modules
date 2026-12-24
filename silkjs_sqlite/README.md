# SilkJS SQLite runtime

This optional package connects the [SilkJS VM](../silkjs/) to the [SQLite binding](../sqlite/). It ports part of [the original Silk's SQLite capability](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/sqlite) and the [node:sqlite wrapper](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/ext/node/internal/sqlite). The ordinary engine has no SQLite link dependency.

## Running

Use a Silk compiler with cross-module private-field Drop support and a system SQLite library with column metadata, window functions, serialization and session support. Linux builds link `libsqlite3.so.0` and macOS builds request `-lsqlite3`. Availability of optional symbols depends on the system build. From this directory run the following commands.

```sh
silk run --backend=direct
silk run --backend=llvm
silk run --backend=direct -O3
silk run --backend=llvm -O3
```

[main.silk](main.silk) builds and executes ES modules using fixtures adapted from [sqlite-smoke.mjs](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/sqlite-smoke.mjs). It uses in-memory databases except for a temporary directory removed after the file backup test. Both backends passed these checks at the default optimization level and at `-O3` on Linux x86-64. The direct build also passed with `--cfg allocChecks`.

## Embedding

Add local dependencies on `silkjs` and `silkjs_sqlite` in your application's manifest. Include the native link flags from [tasks.silk](tasks.silk). Use the same `silkjs` package for the VM and the provider.

1. Parse your entry module in `LexicalContext.moduleSource()` and register it first in a `Bytecode.bundle(alloc)`.
2. Call `silkjs_sqlite.addModule(alloc, &mut bundle)` to register the JS wrapper under `node:sqlite`. Check the returned boolean and propagate allocation failures.
3. Create `var vm = VM.new(alloc, bundle)` and `var host = SqliteDatabase.make(alloc)`. Call `host.run(&mut vm)`. The provider closes its statements, sessions and databases before returning, including when a script throws. A later run starts with fresh state. Do not retain VM values across runs.

```js
import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync(':memory:')
db.exec('CREATE TABLE notes(id INTEGER PRIMARY KEY, body TEXT)')
const put = db.prepare('INSERT INTO notes(body) VALUES (:body)')
put.run({ body: 'hello' })
db.function('shout', text => text.toUpperCase())
const query = db.prepare('SELECT shout(body) AS message FROM notes WHERE id = ?')
for (const row of query.iterate(1)) print(row.message)
db.close()
```

[The runtime CLI](../silkjs_runtime/) composes this provider with its event loop. Its host calls `callScoped` with one VM until `close()`. Callback registrations use a stable slot whose VM pointer is valid only during each native call. This lets the owning runtime move between turns. Standalone clients should use `host.run`.

By default only `:memory:` may be opened. The provider denies additional attachments and backups to files. `SqliteDatabase.withFiles(alloc)` allows native paths accessible to the process. Use trusted applications and input databases. This implementation uses SQLite's platform VFS. It has no original Silk capability-backed virtual filesystem, process isolation, SQL time budget or separate quota for VM result objects.

## Coverage

- `DatabaseSync` supports open, delayed open, close, disposal, `isOpen`, `isTransaction`, scripts, prepared statements, location and limits. Constructor options include read-only mode, busy timeout, foreign keys, defensive mode, double-quoted string literals and statement defaults.
- `StatementSync` supports positional and named parameters, read controls for BigInts and arrays, `run`, `get`, `all`, `iterate`, column metadata, original and expanded SQL, and disposal. Each execution clears previous bindings. Column names are interned once per result and the previous row count guides allocation for repeated full reads. Numbers bind as doubles and BigInts bind as signed 64-bit integers. Unsafe integer reads throw `ERR_OUT_OF_RANGE` unless BigInt reads are enabled.
- `iterate` binds once and steps SQLite on demand. The iterator supports `next()`, `return()`, `for...of`, spread and `Array.from`. An early loop exit resets the statement. A new execution of the same statement supersedes the earlier iterator. One test stops a recursive query of 100,000 rows after exactly two calls to a JS scalar function. The VM retains JS objects until the run ends, so consuming every row still grows the VM heap.
- `function` supports fixed and variable arity, deterministic and direct-only functions and BigInt arguments. `aggregate` tracks state separately for each group and supports start factories, step, result and inverse callbacks for windows. The provider propagates thrown JS values. Out-of-range BigInt parameters and function results are rejected, including values larger than 64 bits. A callback can return a number, a signed 64-bit BigInt, a string, a byte array or a null value.
- `setAuthorizer` accepts a JS function or `null`. It receives the action, two action-specific strings, the schema name and the trigger/view name. The provider enforces the memory-only attachment policy even if a callback allows all actions. `enableDefensive` changes the defensive flag after opening.
- `serialize` and `deserialize` copy a database image for a selected schema. A successful deserialization invalidates existing statements and sessions. `createSession` supports table selection, changesets, patchsets and cleanup. `applyChangeset` accepts JS filter and conflict callbacks. `backup` copies a database to a file with configurable page count per step and returns the total page count. A progress callback receives `totalPages` and `remainingPages` after intermediate steps.
- SQLite errors surface as catchable JS objects with `code`, `errcode`, `errstr` and `message`. The bridge validates handle identities against per-run tables. Closing a database invalidates its children.

## Changeset transfers

The CLI returns an independent Uint8Array for each changeset and patchset.
A standalone engine without the binary prelude continues to get byte arrays.
`applyChangeset` copies the selected byte range before calling SQLite.
A filter or conflict callback can transfer the source ArrayBuffer through
[structured cloning](../silkjs_clone/) without invalidating the in-progress
operation. Re-entering SQLite in either callback raises `ERR_INVALID_STATE`.
The original database remains available after callback errors.

Use `python3 ../silkjs_clone/check.py ../silkjs_runtime/.silk-cache/out/silkjs --modules ../../modules`
to run the [local changeset checks](changes.cjs) and the upstream SilkJS
conflict-callback fixture against Node 24.

## Binary values and statement caching

Blob values, JS function arguments and serialized database images use
Uint8Array in the hosted runtime. Binding a typed view copies only its
selected byte range. Callbacks can now use other native services, including
constructing typed arrays. Re-entering SQLite from a callback is rejected.

Use `db.createTagStore(capacity)` for a bounded cache of prepared statements.
The default capacity is 1,000. Template substitutions bind as SQL parameters,
and recently used statements move to the end of the eviction queue.
Closing and reopening a database or loading a serialized image invalidates
cached queries.

SQLite native extensions require a file-enabled CLI database opened with
`allowExtension: true`. Only load trusted native libraries. Calling
`enableLoadExtension(false)` disables subsequent loads until explicitly
re-enabled. The SQL function `load_extension()` stays disabled. Embedded
runtimes must also grant `Capabilities.sqliteExtensions`.

Run the [typed values and tag store checks](typed.cjs) and compare the
unmodified SQLite fixture byte for byte against Node 24.22.3.

```sh
NODE_REFERENCE=/path/to/node sh check.sh ../silkjs_runtime/.silk-cache/out/silkjs-native \
  ../../modules/silkjs/modules/runtime/tests
```

## Remaining differences

A standalone engine without the binary prelude uses number arrays. Backup
runs synchronously and does not schedule retries when a database is busy.
Some argument validation, exact error subclasses and diagnostics tracing
still differ. No cross-runtime performance measurement is claimed.

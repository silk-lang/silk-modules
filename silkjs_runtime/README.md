# SilkJS runtime and command

This package ports a subset of [SilkJS runtime and CLI at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime) to [the Vel SilkJS engine](../silkjs/). The executable runs JavaScript in that engine. It does not launch another JavaScript runtime. See [the upstream license](LICENSE.silkjs) and [the engine notices](../silkjs/LICENSE.quickjs).

## Build and run

Use the self-hosted compiler with local package support and cross-module private-field Drop linkage. The executable links the system SQLite library and OpenSSL 3 (libssl and libcrypto) for the public package registry. The embedding example only needs SQLite. [SQLite prerequisites](../silkjs_sqlite/README.md) include column metadata, sessions, window functions and serialization. In this directory run the following commands.

```sh
vel build --target silkjs --backend=direct -O3
exe="$PWD/.vel-cache/out/silkjs"
"$exe" --help
"$exe" -p 'const x = 6; x * 7'
"$exe" -e "console.log(require('node:path').join('a', 'b'))"
"$exe" --input-type=module -e "import { setTimeout as wait } from 'node:timers/promises'; console.log(await wait(5, 42))"
printf '%s\n' 'setImmediate(() => console.log(process.argv.slice(2)))' | "$exe" - abc
```

An initial package command dispatches before VM startup. Otherwise the first non-option argument selects a file. Prefix files named like package commands with `./` or `--`. Further arguments belong to the script. `--` ends option parsing. Without a file or expression, the command reads stdin to EOF. `--check` parses the entry without evaluating or following imports. `-e` and `-p` evaluate source text. `-p` prints the last expression before draining pending callbacks. `--input-type=module` and `--input-type=commonjs` override automatic entry parsing.

Use `--max-steps COUNT` to override the application VM limit of 20 million steps for a large workload. The separate TypeScript parser retains its own limit.

The CLI gives scripts access to the process environment and ordinary OS files, including file writes. Only run trusted code and imports. The engine step budget does not constrain native operations, recursion in all native methods or elapsed time. The builtins and host callbacks are not an isolation boundary.

## Native CLI and TypeScript

[Native preparation](../silkjs_native/) adds pinned dependencies for the optional executable. Run these commands from this package after preparing those libraries.

~~~sh
python3 ../silkjs_amaro/prepare.py
vel build --target silkjs-native --backend=direct -O3
native="$PWD/.vel-cache/out/silkjs-native"
"$native" -p 'const value: number = 42; value'
"$native" --experimental-transform-types -p 'enum Answer { Yes = 42 } Answer.Yes'
"$native" -p "require('node:module').stripTypeScriptTypes('const x: number = 42;')"
sh native_tests.sh
~~~

The native executable adds [an in-process inspector](../silkjs_inspector/) with a limited VM module, [WAMR](../silkjs_wamr/), [WASI Preview 1](../silkjs_wasi/), [Amaro](../silkjs_amaro/), the OpenSSL-backed crypto subset, [TLS contexts and memory sessions](../silkjs_tls/), and HTTP/1 and HTTP/2 provider hooks. See [native.vel](native.vel) for registration. [native_tests.sh](native_tests.sh) checks four compiler configurations with allocation checks, comparing crypto operations and TLS context diagnostics against Node and exercising SQLite and WebAssembly alongside HTTP callbacks. The TLS pair tests require the openssl command to create temporary certificates. They open no sockets.

[Node compression](../silkjs_zlib/) provides zlib, Brotli, Zstandard and Web compression streams. The default native build links the system zlib, Zstandard and Brotli libraries. Install their development files before linking. To reproduce the reference deflate byte stream, run `python3 ../silkjs_zlib/prepare.py` and add `--cfg nodeZlib` to the build. The core CLI has no dependency on those libraries.

To load trusted native `.node` addons, build the [Node-API provider](../silkjs_napi/) and set `SILKJS_NAPI_PROVIDER` to its absolute shared library path for `silkjs-native`. This enables CommonJS and ES module default imports, `process.dlopen`, and asynchronous native work. Addons run with full host process permissions. Without that setting the CLI leaves native addon loading disabled.

The native loader uses [a separate parser VM](typescript.vel) without file, environment or SQLite access. It instantiates Amaro only when needed and reuses it across the module graph, then releases it before application code runs. The public stripTypeScriptTypes API has its own lazily initialized parser in the application realm. Embedders can configure a TypeParser, pass it to Runtime.buildWithParser and release it after compilation.

- Files ending in .ts, .mts and .cts are stripped by default, including imports and literal requires. The latter two select ES modules and CommonJS respectively. Explicit file extensions are recommended. Files under node_modules cannot be stripped.
- Eval and stdin first try JavaScript unless an explicit input type was provided. Both --input-type=module-typescript and --input-type=commonjs-typescript request TypeScript directly. The --check option checks the entry without execution.
- --strip-types and --experimental-strip-types enable stripping. Their --no- forms disable it. --experimental-transform-types also enables transformation of syntax such as enums and parameter properties. It implies inline source maps unless --no-enable-source-maps is present. --no-experimental-transform-types restores stripping when enabled. The current mode is available in process.features.typescript.
- The parser omits type checking, tsconfig.json and custom loaders. Diagnostics include the Amaro error code and source snippet. Source-map stack translation, experimental warnings, some eval diagnostics, package format resolution, JSX syntax and the full Node flag surface remain incomplete.

[TypeScript CLI tests](typescript_tests.sh) check mixed module graphs, flags, restricted paths and non-executing checks. The native suite also runs all [28 upstream TypeScript cases](../silkjs_amaro/reference.json), with nine execution checks. Run `SILKJS_RUNTIME_TESTS=../../modules/silkjs/modules/runtime/tests sh native_tests.sh` to include the [adapted inspector tests](../silkjs_inspector/tests.py). Inspector evaluation executes trusted application code in the same VM. No debugger listener is opened.

### Terminal, signal tracing and iterable streams

The native REPL reads terminal input in raw mode and restores the terminal
for evaluation and on close. It supports history, editor input and previews
with side-effect checks. Pass `preview: false` to `repl.start()` to suppress
previews. An active VM script can opt into SIGINT interruption with
`breakOnSigint: true`, including inside an `Atomics.wait` call.
Use `--trace-sigint` or `util.setTraceSigInt(true)` for a stack on
interrupt, and `--trace-uncaught` to print source locations for throws.

Enable `node:stream/iter` and `node:zlib/iter` with
`--experimental-stream-iter`. The modules load on demand. Pipelines carry
batches of bytes, and each compression transform keeps a native codec open
across batches until its final flush or cancellation. This example reads
compressed data as it becomes available.

```sh
"$exe" --experimental-stream-iter --input-type=module -e '
  import { pull } from "node:stream/iter"
  import { compressGzip } from "node:zlib/iter"
  ;(async () => {
    for await (const batch of pull(["first", "second"], compressGzip())) {
      console.log(Buffer.concat(batch).length)
    }
  })()
'
sh startup_tests.sh "$exe" /path/to/modules/silkjs/modules/runtime/tests
```

### Watching files and running package scripts

`--watch` restarts the entry process when its CommonJS, ESM or worker
dependencies or environment files change. The supervisor receives module
paths over a private IPC channel. Use `--watch-path PATH` to select a file
or directory instead. `--watch-kill-signal SIGUSR2` changes the restart
signal and `--watch-preserve-output` retains the previous terminal output.

`--run NAME` looks up the nearest package manifest, adds each ancestor's
`node_modules/.bin` to the executable search path, and sets
`NODE_RUN_SCRIPT_NAME` and `NODE_RUN_PACKAGE_JSON_PATH`. Arguments after
`--` reach the script as separate shell arguments.

## Package commands

The CLI integrates [silkjs_pm](../silkjs_pm/). From a directory with a package.json, these commands install project dependencies or work with the shared workspace. The examples below assume the workspace contains a package named `app`.

```sh
"$exe" install
"$exe" ci --offline
"$exe" install --filter app...
"$exe" add --filter app left-pad@1.3.0
"$exe" update left-pad
"$exe" remove --filter app left-pad
"$exe" run --filter app build -- 'two words'
"$exe" run -r test
"$exe" exec --filter app sh -c 'echo "$npm_package_name"'
```

- `install` or `i` reuses a matching sjs.lock, keeping compatible pins during re-resolution. `ci` or `install --frozen-lockfile` requires a matching lockfile. With `--offline`, metadata and verified archives must already be cached. A current lockfile skips metadata requests. Set `SILKJS_STORE` to override `$HOME/.silkjs/store`. The user, workspace root and current directory .npmrc files supply HTTPS registry, offline and save-exact settings, in increasing precedence.
- `add` accepts package names and explicit ranges. A bare name saves a caret range from latest. Use `-E` for the exact release, `-D` for development, `-O` for optional or `-P` for production. `remove` also accepts the aliases `rm`, `un` and `uninstall`. `update`, `up` and `upgrade` refresh all pins or just the named packages.
- The CLI discovers the enclosing workspace from package.json and uses its root lockfile. `-w` selects the root for edits and scripts. `--filter name` or `-F name` selects a member. Repeat filters for an install. Append `...` to include workspace dependencies. Unselected workspace links survive filtered installs.
- `dlx [--offline] package[@range] [args...]` installs into the store and runs the selected binary in the calling directory. An exact version reuses its lock. Tags and ranges are resolved again. Only use packages you trust.
- `run` or `run-script` lists project scripts or executes one with its pre/post hooks. `-r` runs the named scripts of workspace members in dependency order, excluding the root. `exec` invokes a command directly. Both propagate the child status. Local and root node_modules/.bin precede PATH. The CLI provides a temporary fallback for `node` when it is absent from PATH.
- Only use trusted scripts and project directories. `run` and `exec` launch processes with the caller's OS permissions. Install commands run project lifecycle scripts and dependency scripts explicitly approved in the root manifest’s `allowBuilds`. Use `--ignore-scripts` to skip both. The installer refuses unmanaged node_modules directories. It replaces managed trees, so edits inside them can be lost. See [installation limits](../silkjs_pm/README.md#installing-on-posix).

## Embedding

[The example](example/main.vel) supplies a module as an in-memory string, exports two native host functions, drives timers, runs a SQLite callback on a later turn and checks filesystem, environment and exit behavior. Its command is `cd example && vel run --backend=direct`.

- Call `Runtime.build` with an allocator, normalized absolute entry filename, source, parsing mode, argument strings, `Capabilities` and an empty diagnostic buffer. A compile or link failure returns `.None` with details in the buffer. `Runtime.buildWith` additionally accepts an array of `MemoryModule` values containing a name and source. These sources precede disk lookup.
- Empty capabilities disable OS file reads and writes, environment enumeration and SQLite. Enable `files`, `writes`, `environment` and `sqlite` as required. SQLite defaults to in-memory databases unless both file permissions are on. The host still exposes the working directory, OS, CPU architecture, process ID and clocks.
- Use `run()` to drive the runtime through completion. Alternatively call `turn(maxWaitMs)` until it returns `Turn.Finished`. The first call evaluates the entry. Later turns execute one queued callback each, giving priority to next ticks and microtasks. The wait argument limits sleeping for the next timer. A callback or a nested await may run longer. `turn(0)` polls the queue. `timeout()` gives the next delay in milliseconds, or `.None` if no jobs remain. `finish()` dispatches the exit event and closes native database resources.
- Pass `turnWith(maxWaitMs, name, &mut host)` on every turn, including the first, to install one additional global function backed by a `NativeHost`. The runtime borrows the provider for one turn and never keeps its pointer between calls. Use the same name and host each time. To register multiple hosts, call `turnWithExtensions(maxWaitMs, slots)` on each turn. The mutable slice contains `Extension` entries with distinct names and mutable `NativeHost` references. The example uses `hostAdd` and `hostAgain`.
- `Runtime.buildWithBuiltins` takes the same arguments as `buildWith` plus a slice of `Builtin` records before the diagnostic buffer. A record such as `{ "arithmetic", "add", "globalThis.__builtin.arithmetic={add:globalThis.hostAdd}" }` registers the names `arithmetic` and `node:arithmetic`. ES imports see a default export and the space-separated named exports. CommonJS uses the same object. Supply an empty name and member list for scripts that only install globals. Each source runs inside a function after the standard prelude and before the entry. Only include trusted provider code.
- Read `output()`, `errors()` and `status()`. Call `clearOutput()` once both streams have been consumed. `completion(&mut bytes)` formats the entry's completion value. `diagnostic(error, &mut bytes)` adds a source name, byte offset and error description for runtime failures. `process.exit()` ends the runtime without exiting the embedding process.

## Current behavior

[The loader](loader.vel) follows static ES imports and re-exports, dynamic imports and literal CommonJS `require` calls. It resolves relative paths, absolute paths and packages in enclosing `node_modules` directories, including package.json main entries, index files and JSON data. [Package lookup](resolution.vel) handles scoped names, self references, relative import maps, conditional exports and wildcard subpaths. Conditions follow package key order, with `node`, `default` and either `require` or `import` enabled. Add more with `-C name`, `--conditions=name` or simple whitespace-separated condition flags in `NODE_OPTIONS`. Supplied memory modules use the same lookup rules and take precedence. Disk fallback requires `Capabilities.files`. Disk dependencies resolve symlinks before searching for further imports, so isolated installs resolve transitive dependencies from the virtual store. ES module imports use live bindings. CommonJS factories execute on first use and cache their exports. Default imports of common `.cjs` and JSON files are supported.

For computed imports the runtime retains the original resolver configuration and compiles unseen dependencies on demand. New modules link against existing namespaces and keep their live bindings across collection. [The regression test](builtins/dynamic-import.cjs) creates a cycle, exercises a failed link, then adds a CommonJS dependency that imports JSON. Late TypeScript transformation and arbitrary computed `require` targets remain limited.

The native CLI loads [the WebSocket client](builtins/websocket.vel) on first use. When the package resolver finds an installed `ws` package, its CommonJS and ESM entry points share [one implementation](builtins/ws.vel) using the HTTP upgrade event and the native socket reactor. Per-message deflate is not negotiated. [Network tests](network_tests.sh) exercise the upstream installed-package and real-peer cases when given the upstream tests directory.

[The event loop](loop.vel) uses monotonic deadlines with a timer heap and separate FIFO queues for next ticks, microtasks and immediates. [The bootstrap](bootstrap.vel) provides process arguments, exit and lifecycle listeners, console and process streams, `performance.now`, `Date.now`, timers, promises, event emitters and basic globals. [The native host](host.vel) implements OS and database calls. Builtin subsets include `node:buffer`, `node:util`, `node:util/types`, `node:process`, `node:console`, `node:path`, `node:os`, `node:events`, `node:module`, `node:perf_hooks`, `node:assert`, `node:fs`, `node:fs/promises`, `node:timers`, `node:timers/promises` and [`node:sqlite`](../silkjs_sqlite/). The Node version fields indicate the target API level. `process.versions.silkjs` identifies this implementation.

[Promises](../silkjs/promises.vel) keep hidden reaction records in the VM. The [promise checks](promises.cjs) cover thenable adoption, first settlement, custom constructors and species, iterator closing, ordered combinators, `finally`, `try` and `withResolvers`. The SilkJS extensions `allKeyed` and `allSettledKeyed` preserve enumerable string and symbol keys in null-prototype results.

## Embedded calls and object lifetime

After `Runtime.start()`, use `callText(allocator, name, inputs, slots, out)` to call a global function by name with string arguments. The function must return a string. The runtime appends its bytes to the supplied buffer. Call this method between turns, before the runtime finishes. An empty extension slice is valid. The [React driver](../silkjs_react/main.vel) demonstrates repeated calls with one runtime.

`Runtime.collect()` traces queued callbacks and all ordinary VM roots. It returns false before startup, after allocation failure during startup, when SQLite is enabled, or when the host has passed nonempty native extension slots. External providers can retain JS values beyond a turn and have no root enumeration hook yet. Collection only runs on explicit request. In a traceable embedding, set `Capabilities.exposeGC` to expose a guest `gc()` that requests collection at the next turn boundary. See [the engine API](../silkjs/README.md) for lower-level embedding rules. The [embedding example](example/main.vel) checks callback and closure lifetime over repeated collections.

`Runtime.snapshot(a)` captures a [heap graph](../silkjs/README.md#heap-snapshots) including queued callbacks. It follows the same startup and host restrictions as collection and can run without collecting first. Pass a separate allocator to keep diagnostics outside guest accounting. Run `vel build --target heap-tests --backend=direct -O3 --cfg allocChecks` and `.vel-cache/out/heap-tests` to check the guest JSON consumer, shared backing stores, conditional ownership, numeric ID limits and allocation balance.

[Collections](collections.vel) implement insertion order, live iteration, deletion, NaN and signed zero keys for Map and Set. The [collection CLI tests](collections.cjs) cover set algebra, insertion helpers, constructor errors and grouping. Small tables use linear searches. Larger tables use a native hash index which stores positions into ordinary traced arrays. Deletion-heavy tables compact while preserving the insertion order of live iterators. WeakMap, WeakSet, WeakRef and FinalizationRegistry use private VM slots. After a successful collection, registries queue immediate cleanup jobs. Holdings stay alive while their target and unregister token are weak. Unregistering before delivery cancels matching cells. WeakMap values are traced only when both the map and its key remain reachable. Explicit collections between turns clear unreachable weak references before IDs can be reused. Non-registered symbols are valid weak targets. Run `vel build --target weak-tests --backend=direct -O3 --cfg allocChecks` and `.vel-cache/out/weak-tests` to exercise weak-key cycles, chained retention, cleanup cancellation and object ID reuse. Pass the original `../../modules/silkjs/modules/engine/tests/silkjs/weak_collection_ephemerons.js` path to the executable to check host scheduling and weak-key cycles across timers. [cli_tests.sh](cli_tests.sh) compares [semantics.cjs](semantics.cjs) against Node, including collection, descriptor and regular-expression cases.

## Binary data and filesystem access

[Blobs and files](../silkjs_blob/) support object URLs, file-backed reads
and byte streams. [Structured cloning](../silkjs_clone/) handles cyclic
graphs, transfers ArrayBuffer storage and preserves shared buffers within
one VM. The native executable also runs [workers](workers.vel) on system
threads. Each worker has its own runtime, event loop, module graph and
native providers. The [routing directory](routing.vel) shares no VM values.
It routes messages, pins shared buffers and coordinates atomic waits and
[worker locks](worker_locks.vel). The JS worker implementation loads on
first use in the parent and during worker initialization.

The [Navigator getters](builtins/navigator.vel) expose the host platform,
Node user agent, default Intl language and hardware concurrency.
`navigator.hardwareConcurrency` caches `os.availableParallelism()`, which
reports the online CPU count from Vel's thread runtime. In native workers
`navigator.locks` and `require('node:worker_threads').locks` expose the
same manager. Its queue grants shared readers in order, honors exclusive
writers, supports cancellation and releases locks on worker exit.
`locks.query()` lists only the calling environment's requests. Local
releases wake queued work through microtasks. Outstanding requests poll
for remote releases and revocations on a one-millisecond timer.

[`node:diagnostics_channel`](builtins/diagnostics.vel) provides weakly
registered named channels, scoped store binding, synchronous and asynchronous
tracing, and callback tracing. Worker locks publish `locks.request.start`,
`locks.request.grant`, `locks.request.miss` and `locks.request.end` to
subscribed channels in the requesting runtime.

[`node:async_hooks`](builtins/async_hooks.vel) instruments promise reactions,
timeouts, intervals, immediate callbacks, ticks and microtasks while hooks or
async-local stores are active. DNS lookups, service requests and record queries register their own async resources. `AsyncLocalStorage.run` restores the previous
context when its callback returns. Queued work inherits its captured context.
Native resources outside these scheduling paths still lack lifecycle hooks.

[`node:trace_events`](builtins/trace_events.vel) combines category ownership
across callers. It writes JSON in batches of up to 128 events and flushes on
disable and process exit. Main-thread producers cover asynchronous hooks,
filesystem calls, diagnostic channels, explicit GC requests and
[`perf_hooks`](builtins/perf_hooks.vel) marks, measures and timed functions.
Remote worker events and inspector trace collection remain unsupported.
For example, the native CLI accepts the following flags.

```sh
.vel-cache/out/silkjs-native --trace-event-categories=node.perf.usertiming \
  '--trace-event-file-pattern=events-${pid}-${rotation}.json' \
  -e "performance.mark('start')"
```

The native [`node:v8` module](builtins/v8.vel) writes V8 wire format 15 and
reads formats 13 through 15. Its default serializer copies only the visible
portion of a view. The [wire tests](builtins/v8-serialization.cjs) compare
serialized values directly with Node. Object queries walk the reachable VM
graph. Heap snapshots use the inspector's DevTools projection, with borrowed
parent references identified when a promise hook captures a snapshot.
CPU profiling and promise hooks share the runtime's existing instrumentation.
V8-specific heap code statistics, C++ heap statistics and unsupported engine
flags report `ERR_NOT_SUPPORTED`.

With `--expose-gc`, [GCProfiler](builtins/gc_profile.vel) and
`PerformanceObserver` report explicit GC requests. The profiler measures
allocated VM storage and bytes retained by a nonmoving reachability pass
over the active frames, VM roots and event loop. Space names describe the
measured young, retained and code storage. They do not measure process RSS.
While native extensions can retain values outside the graph, the VM avoids
reclaiming slots during a JavaScript call. At the next turn boundary,
the VM clears unreachable weak references and queues cleanup callbacks
before the N-API provider processes its own weak handles. Use `Runtime.collect()` in a traceable host for
physical reclamation.

[Process diagnostics](builtins/process_script.vel) load when the program
accesses the report, finalization, reference or active-resource APIs.
The CLI accepts `--report-directory`, `--report-filename`, `--report-compact`,
`--report-uncaught-exception`, `--report-on-fatalerror`, `--report-on-signal`
and `--report-signal`. Reports contain environment variables by default.
Use `--report-exclude-env` before sharing diagnostic output. Network details
are omitted when unavailable or when `--report-exclude-network` is set.
System statistics and heap sizes come from the OS and VM respectively.
On macOS the current implementation reports peak resident size for RSS.

The event loop polls nonrecursive `fs.watch` handles alongside sockets,
using inotify on Linux and kqueue on macOS. Darwin reports the watched
path basename when the OS supplies no child name. Signal reports belong
to the main CLI thread. This implementation of `process.kill` only supports
the calling process. PBKDF2 callbacks and system DNS lookups are deferred
to the event loop, where CPU-intensive or slow calls can delay other jobs.

During a report, each [worker](worker_report.vel) copies its own heap sizes
and stack at a safe point. A worker blocked inside native code can miss
the 150 ms deadline. Its entry then records the reason for the missing
snapshot. The report retains no references into a worker VM.

Run `sh process_tests.sh .vel-cache/out/silkjs-native ../../modules/silkjs/modules/runtime/tests`
to check filesystem events, request ownership, startup options, report
files, signals, exception handling, finalization and worker snapshots.
An optional provider and addon pair also exercises
[native fatal reports](../silkjs_napi/README.md#fatal-reports).

Run `sh worker_tests.sh .vel-cache/out/silkjs-native ../../modules/silkjs/modules/runtime/tests`
to check isolation, transfer, cancellation, script and module entry,
options, thread routing, CPU and stack controls, heap limits, live CPU and
allocation profiles, heap snapshots, locks and file-backed Blob
behavior against the original tests. Omit the second argument for the
standalone isolation, context, timing and diagnostic tests. Portable and embedded hosts still provide local
MessageChannel, MessagePort, receiveMessageOnPort and clone/transfer marks.

[Worker profiling](worker_profiles.vel) runs requests on the owner VM during
instruction budget checks. This permits sampling and snapshots while a guest
loop stays busy. The old-generation size option limits the worker's total VM
allocation budget. The reported heap space sizes describe a unified heap.
The young-generation and code-range options are reported without independent
space budgets. Worker inspector sessions can connect to the main thread and the parent
can pause startup and send commands through NodeWorker. See the
[inspector tests](../silkjs_inspector/tests.py) for the full routing check.
Other limitations include shared
environment updates, full port lifecycle and bidirectional
transfers, and browser stream transfers. The parent and child use bounded
polling to service thread messages. CPU usage is sampled at worker turns
and sends. The JS call limit scales with the configured stack up to the
engine's normal recursion cap.

`Buffer`, `DataView` and numeric typed arrays use VM-backed `ArrayBuffer` and `SharedArrayBuffer` storage. Indexed views support signed and unsigned 8-, 16- and 32-bit integers, clamped bytes, 16-, 32- and 64-bit floating-point values, and 64-bit BigInts. BigInt accessors preserve all 64 bits and distinguish signed and unsigned reads. A buffer made from an existing ArrayBuffer, or returned by Buffer.slice or subarray, shares its byte range. Buffer.from on a typed array converts each element to a byte. Supported encodings include UTF-8, UTF-16LE, Latin-1, ASCII, hex, base64 and base64url. Integer methods cover widths of 1–6 bytes. Float and double methods use the chosen byte order. The initial storage limit for an ordinary allocation is 256 MiB. Unsafe allocation methods return zero-filled storage.

The runtime supplies `TextEncoder`, `TextDecoder`, `atob` and `btoa`. UTF-8 decoding handles malformed sequences, fatal decoding, BOM options and split multibyte sequences. The default `node:fs` read returns a Buffer and encoded reads return strings. Writes respect the actual offset and length of a view. Directory listing, stat, lstat and realpath have synchronous, callback and promise forms. POSIX path helpers include relative, parse and format. The util subset includes argument parsing, callback adaptation and byte-type predicates.

[Binary tests](binary_tests.sh), including [numeric view cases](typed.cjs) and [1,027 BigInt output records](bigint.cjs), compare the CLI with Node 24 for both compiler backends at `-O0` and `-O3`. Set `SILKJS_RUNTIME_TESTS` to include the unchanged upstream [buffer-codecs-smoke.cjs](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/buffer-codecs-smoke.cjs). All 3,372 records of that test matched Node on Linux x86-64 across these four builds.

```sh
SILKJS_RUNTIME_TESTS=../../modules/silkjs/modules/runtime/tests bash binary_tests.sh
```

## Startup and measurements

The standard bootstrap is compiled once into [image.vel](image.vel). The image includes instructions, source offsets, constants, strings and function metadata for a single dependency-free module. Project-specific code, CommonJS factories and optional host providers still compile at startup. The loader checks the source hash, encoded payload and bytecode version, falling back to compilation of the embedded source when the image is stale. No on-disk cache is consulted. This is a private build artifact. The unpacker requires trusted, matching engine output.

After editing [bootstrap.vel](bootstrap.vel), [collections.vel](collections.vel), [util.vel](util.vel), [promises.vel](../silkjs/promises.vel) or [the binary prelude](../silkjs/binary.vel), run the generator from this directory. When the emitter, opcode assignments, value tags or module initialization change incompatibly, bump `PRELUDE_VERSION` in [bytecode.vel](../silkjs/bytecode.vel) as well. The generator round-trips the image before writing it. The check command reads and compares the existing file.

```sh
vel run --target silkjs-image
vel run --target silkjs-image -- --check
```

The native CLI has its own image for the always-enabled providers. Node-API stays optional. After editing any of their scripts, run `vel run --target silkjs-native-image` and `vel run --target silkjs-native-image -- --check` with the native dependencies available. A source hash mismatch falls back to compiling the current scripts at startup. On Linux x86-64 with Direct at `-O3`, precompiling these providers reduced median child CPU time for `-p '1 + 1'` from 17.27 ms to 11.90 ms over 31 alternating pairs. The native binary grew by about 1 MiB.

[bench.py](bench.py) builds three optimized configurations, checks the output of each command, then reports median elapsed and child CPU time for separate processes. The source configuration recompiles the bootstrap and uses linear property searches. The image configuration restores the bootstrap and keeps linear searches. The default configuration also caches indices for named properties. The benchmark warms each configuration and rotates its position each round. The optional runtime tests directory must contain the trusted upstream codec fixture.

```sh
VEL=/absolute/path/to/vel python3 bench.py --trials 15 --runtime-tests ../../modules/silkjs/modules/runtime/tests
```

The following Linux x86-64 medians compare the source and default builds over fifteen alternating rounds at -O3. Times include process startup. Other jobs shared the machine. The two configurations use the same Vel interpreter. See [the React comparison](../silkjs_react/README.md#comparison-with-silk) for measurements against the original Silk engine.

| Workload | Direct CPU ms | Direct elapsed ms | LLVM CPU ms | LLVM elapsed ms |
| --- | --- | --- | --- | --- |
| Startup | 6.83 → 5.26 | 10.72 → 13.14 | 9.14 → 7.01 | 22.60 → 14.15 |
| Buffer | 10.07 → 7.59 | 10.97 → 8.38 | 9.53 → 7.29 | 20.77 → 14.04 |
| 40,000 property reads | 24.33 → 10.15 | 26.20 → 10.84 | 33.08 → 13.95 | 92.57 → 42.81 |
| 20,000 array reads | 19.18 → 17.23 | 42.64 → 43.98 | 16.25 → 14.00 | 69.81 → 61.51 |
| Upstream codecs | 107.70 → 99.48 | 146.06 → 138.82 | 85.75 → 76.46 | 308.68 → 310.24 |

The direct executable grew from 2,721,416 to 2,787,152 bytes and the LLVM executable from 1,281,304 to 1,346,840 bytes. The field cache uses 1 KiB per VM. Lookups recheck the key at every hinted index, including after deletion and redefinition.

## Validation

Set `VEL` to an absolute compiler path or use a `vel` on PATH. The CLI script builds executable variants with both backends and optimization levels 0 and 3. It creates a temporary local module graph and removes it on exit. The tests adapt scenarios from upstream [console-direct-smoke.cjs](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/console-direct-smoke.cjs) and [embed_smoke.silk](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/src/embed_smoke.silk).

```sh
bash cli_tests.sh
bash pm_tests.sh
(cd example && vel run --backend=direct && vel run --backend=llvm)
```

[pm_tests.sh](pm_tests.sh) takes an optional absolute path to the executable. It uses Python 3 to generate a temporary offline cache and trusted package fixtures adapted from [package-manager-smoke.cjs](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/tests/package-manager-smoke.cjs). It checks exact manifest edits, lockfile reuse without metadata, stale and missing lock failures, failed adds, isolated dependency loading, nested workspaces, filtered installs, script ordering, node fallback and child exit status. It never requests a registry.

For an optional differential run with the pinned checkout and Node installed, use the following command. The script executes the trusted files in [the engine fixture list](../silkjs/runtime-fixtures.txt) and [the host fixture list](host-fixtures.txt). The lists contain 252 scripts. The longest number conversion workload uses an explicit budget of 100 million VM instructions. The embedded runtime and CLI smoke checks passed on both backends at `-O0` and `-O3`.

```sh
SILKJS_TESTS=../../modules/silkjs/modules/engine/tests bash cli_tests.sh
```

## Remaining differences

- Async functions suspend at explicit awaits and resume on the microtask queue. Async generators serialize requests and drain outstanding operations after completion. Top-level await, for-await loops and delegation to async iterators still drive queued jobs synchronously while waiting. Unhandled rejection tracking, timer handles with ref/unref semantics, worker I/O and exact Node scheduling order remain incomplete. Filesystem callbacks schedule synchronous operations on the immediate queue.
- Script entry variables are scoped to a compiled source unit. CommonJS dependencies are discovered ahead of time. Computed module requests, full CommonJS wrappers and ESM interoperation, export maps, import attributes, package type rules, entrypoint symlink behavior, loaders and network sources are incomplete. `import.meta.url` is the registered module identifier.
- The byte APIs omit shared-memory concurrency and some typed-array prototype methods. DataView and typed-array prototypes, detached state, invalid arguments and type coercion differ in some cases. Full Web Streams backpressure, filesystem watchers, MIME utilities and most OS APIs are still missing. Error subclasses, object inspection, console formatting, stream interleaving and process environment mutation differ from Node. The VM retains JS objects and strings until explicit collection or teardown.
- Package commands omit shared repository build caching and registry authentication. REPL, TypeScript, the Node test runner, workers, JavaScript child process APIs, crypto, Fetch, WebAssembly, native addons, application bytecode images and inspector integration remain outside the default executable. See [the engine limits](../silkjs/README.md) and [SQLite differences](../silkjs_sqlite/README.md). No cross-runtime performance or full compatibility claim has been established.

## Embedding and packaging

The [embedding examples](smoke/) exercise a minimal core and a host with WAMR and native services. Use `Runtime.setVariable` and `Runtime.setDirectory` before starting the VM. With disk access disabled, `Runtime.addFile` populates a virtual directory tree under the configured path. All three methods copy their inputs. The virtual directory is for file operations. Bundled module resolution still uses `MemoryModule`.

Run `vel task check` in [silkjs](../silkjs/) to exercise the engine, package manager, external runtime host and CLI with both backends. `vel task check-capabilities` checks the [runtime package graph](capabilities/graph.md) independently.

## Socket reactor

The CLI and its workers enable TCP, Unix domain streams and UDP. Embedded
hosts opt in with `Capabilities.network`. The JS bindings for
[`net` and `dgram`](builtins/net.vel) load on first use. Each event loop
owns [its descriptors](builtins/sockets.vel). It polls them with the next
timer deadline, alternates socket and immediate callbacks when both are
ready and retains callback roots until the handles close. Unreferenced
sockets alone do not keep a CLI process alive.

[`dns` and `dns/promises`](builtins/dns_script.vel) load only when requested
and require the network capability. Resolver instances support independent
servers, local addresses, cancellation, timeouts and UDP requests with TCP
fallback. [Vel](builtins/dns.vel) encodes each question, checks incoming
transactions and calls the system resolver for `lookup` and `lookupService`.
The system calls run on the event loop and can block it. Explicit record
queries use the nonblocking socket reactor. Default servers come from
`/etc/resolv.conf` when readable, otherwise the IPv4 loopback resolver.

In the native CLI, [`http`](builtins/http.vel) combines the socket
reactor with the [incremental parser](../silkjs_llhttp/). It queues
pipelined responses in request order, supports streaming and trailers,
and pools idle client sockets by origin. Upgrade handoff, CONNECT tunnels,
the full Agent option set and Node's timeout policies remain incomplete.

The [`silk:serve`](builtins/serve.vel) factory accepts a Fetch handler,
listens on an IP address or localhost and provides `url`, `pendingRequests`,
`ref()`, `unref()` and `stop(force)`. The handler can return a Response
or a promise. The adapter buffers incoming bodies before calling the
handler. It streams outgoing ReadableStreams with backpressure, preserving
the HTTP pipeline order. The native direct-write fast path in Silk has
no separate Vel implementation yet.

Run `sh network_tests.sh .vel-cache/out/silkjs-native ../../modules/silkjs/modules/runtime/tests`
with Node 24 to compare the original reactor test and selected HTTP, TCP and UDP fixtures against Node. The local
tests also check immediate queue fairness, empty UDP datagrams, resolver
isolation, system lookup and DNS packets against a local test server.
Omit the directory for the local test alone.

The native CLI supports `node:cluster` over child-process IPC. The primary
binds shared ports. It passes duplicate socket descriptors for UDP and
`SCHED_NONE` listeners via a separate Unix socket pair. Under `SCHED_RR`
it queues incoming TCP connections and hands the oldest to the worker that
has been idle longest, as Node's `RoundRobinHandle` does. A worker rejoins
the back of the idle queue once it acknowledges the connection. The primary
keeps its descriptor until then, so a connection refused by a closing server
or held by a worker that exits goes to another worker. Workers negotiate
TLS and select the secure context through `SNICallback`. The local
[rotation test](builtins/cluster.cjs) verifies eight successive connections.
The upstream transport tests also check close, disconnect and worker death.

The socket layer targets Linux and macOS. Name lookups use the blocking
system resolver. Multicast controls, descriptor adoption, abstract Unix
addresses and automatic fallback across IP families are
still missing.

## Address conversion

The [inet module](inet/mod.vel) parses and formats IPv4 and IPv6 addresses with no heap allocation. The runtime package re-exports all five functions. Pass a writable slice of at least 16 bytes to `ip4Sockaddr`, or 28 to `ip6Sockaddr`. They write a Linux or Darwin socket address on success and return −22 on invalid input. A named IPv6 zone uses the local interface index. The port occupies bytes 2 and 3 in network order.

`ip4Text` and `ip6Text` format raw octets into a caller buffer of at least 15 and 45 bytes respectively. `sockaddrText` accepts a complete socket address and appends a NUL. Give it at least 16 bytes for IPv4 or 46 for IPv6. The returned length excludes the NUL.

```sh
vel --root inet --backend=direct -O3 -o /tmp/silkjs-inet-tests inet/tests.vel
/tmp/silkjs-inet-tests
```

## File providers

The [files module](files/mod.vel) exposes the common `Files.execute` interface and the `FileCall` and `FileOutcome` records. Construct one outcome with `FileOutcome.new(a)` and reuse it across calls. The returned status and `out.code` are zero on success or a negated errno. The input data is borrowed only during the call. The outcome owns any returned text, bytes, or names.

- `MemoryFiles.new(a)` maintains directories, file contents and open descriptors beginning at 1000. `addFile` creates missing parent directories. The runtime uses this provider when the embedder seeds virtual files with disk access disabled. Scripts can read and write files in existing virtual directories subject to their write permission. They cannot reach the host disk through the mount.
- `OsFiles` uses the supplied allocator and native filesystem. `RootedFiles.new(a,root)` places normalized paths beneath an absolute host directory and strips the prefix from returned paths. It follows symbolic links, so use a trusted tree.
- `GrantedFiles.new(a)` starts with no allowed paths. `grant` accepts absolute names, including a future save destination. It checks both names for moves and the resolved target when following a link. Checks and operations are separate, so callers must prevent untrusted concurrent filesystem changes.
- `EmptyFiles` returns the platform's ENOSYS error.

The provider interface is synchronous. Callers must serialize access to a shared instance. Descriptor operations take already-open descriptors. Memory files forward standard streams to the host. A positioned read or write sets `positioned` and provides `position`. Reads take `size` and place their bytes in `out.text`. Ordinary writes consume `data`. The current JS filesystem surface uses a subset of the provider operations.

Run the provider tests and the script-level mount test in this directory.

```sh
vel --root files --backend=direct -O3 -o /tmp/silkjs-file-tests files/tests.vel
/tmp/silkjs-file-tests
vel build --target mount-tests --backend=direct -O3 --cfg allocChecks
.vel-cache/out/mount-tests
```

### Web Storage

Pass `--experimental-webstorage` to enable the Web Storage globals.
Each runtime and worker has an independent in-memory `sessionStorage`.
Add `--localstorage-file PATH` to enable a persistent `localStorage`
shared through SQLite. The file opens on the first operation. The schema
stores UTF-16LE keys and values, with an atomic 10 MiB quota per store.
Embedded hosts can call `Runtime.enableStorage` before execution and need
SQLite, file and write access. Builds with `silkjsNoSqlite` omit the store.

Run `silkjs-native --experimental-webstorage storage_tests.cjs` for local
checks. With `SILKJS_RUNTIME_TESTS` pointing to the upstream runtime tests,
`native_tests.sh` also checks concurrent processes, worker isolation, quota
boundaries, lazy initialization and reentrant property replacement.

### Module lookup and preloads

The native runtime supports `module.findPackageJSON`, `isBuiltin`,
`createRequire`, `globalPaths`, `_initPaths`, caller-specific search paths and
computed CommonJS loads. Classic global directories apply to CommonJS only.
Use `--preserve-symlinks-main` for entry identity or `--preserve-symlinks` for
dependency identity. `--require` preloads run before `--import` preloads,
including those selected by `NODE_OPTIONS`. Each ESM preload completes before
the next starts. The native CLI supports both forms with eval and stdin.

Synchronous `module.registerHooks` callbacks intercept require, resolve and
import. The asynchronous `module.register` API runs resolve, load and
initialize callbacks on a dedicated worker and supports transferred ports.
An ES module entry with preloads links after those preloads have completed.

`NODE_COMPILE_CACHE` or `module.enableCompileCache()` enables an on-disk
cache for module compilations. Each file contains a Node-compatible CRC
header and a versioned SilkJS payload. Validated expression bytecode can be
reused across processes. The compiler still parses source and reconstructs
bindings, control flow, references and debug locations in the new program.
Entries publish atomically at completion. `NODE_COMPILE_CACHE_PORTABLE=1`
keys files relative to the cache, and `NODE_DISABLE_COMPILE_CACHE` disables it.

`--enable-source-maps` also enables mapping of error stacks and call sites.
Use `module.setSourceMapsSupport` to change map collection at runtime. The
registry understands inline base64 and local relative source-map files.
Installed postgres.js packages can accelerate complete DataRow batches.
Unknown package layouts, transformed rows and custom parsers retain the
package decoder.

Run `sh module_tests.sh .vel-cache/out/silkjs-native` to verify linked file
identity, startup and worker preloads, hooks, cache reuse, source maps, idle
CPU and PostgreSQL output against the upstream tests.

### Native test runner

`node:test` and `node:test/reporters` load on demand. The native CLI accepts
a single entry with `--test`. Use `run({ files })` to run a list of files in
child processes or `isolation: 'none'` to share the current process. Test
coverage adds source counters during loading only when requested. Instrumented
code can have different debugger offsets. Automatic test discovery, watch mode
and arbitrary reporter modules remain unsupported.

Run `sh test_runner_tests.sh` for the ESM context and reporter checks and the
upstream plan, snapshot, mocking, execution and coverage harnesses. Supply
`NODE` to select the reference executable (tested with Node 24.22.3).

### Single executable applications

The Linux CLI can launch a CommonJS entry and named assets from a single ELF executable.
For an application with `main.cjs` and `message.txt`, save this configuration in `sea.json`.

```json
{"main":"main.cjs","output":"app.blob","useCodeCache":true,"assets":{"message":"message.txt"}}
```

```sh
runtime="$PWD/.vel-cache/out/silkjs"
"$runtime" --experimental-sea-config sea.json
python3 tools/sea.py --runtime "$runtime" --blob app.blob --output app
./app
python3 tests/sea-smoke.py "$runtime"
```

Paths in the config resolve from the working directory. The footer carries the entry source,
an optional SilkJS expression cache, and the asset table. The runtime verifies the checksum
before launch. Use `require('node:sea').getAsset('message', 'utf8')` to read the bundled
text. `getRawAsset`, `getAsset` and `getAssetAsBlob` produce independently owned views.
The injected require function accepts builtins. Bundle application dependencies into the
entry beforehand. Snapshot serialization and signed Mach-O packaging are unavailable.

### Runtime internationalization

The native runtime installs a separate lazy `Intl` namespace in each VM context.
On Linux, the first locale-sensitive operation tries the versioned ICU4C
libraries `libicui18n.so.80` down through `.70` using their corresponding
versioned C symbols. The provider requires a complete compatible symbol set.
It closes the library with the host. No ICU headers or link flags are needed.

Set `SILKJS_NO_ICU=1` to exercise the built-in path. Hosts without environment
access, hosts without ICU and other platforms use that path automatically.
The built-in CLDR data covers decimal formatting, calendar patterns, plural
rules and segmentation. Its extra display names, time-zone offsets, list
patterns and relative-time vocabulary cover fewer locales than ICU. In
particular, built-in named zone offsets do not track historical daylight
saving changes. The runtime's `supportedValuesOf` lists, part splitting and
duration options are subsets of ECMA-402.

Run `NODE=/path/to/node sh intl_tests.sh .vel-cache/out/silkjs-native` with
Node 24 to compare both paths against the upstream 48-report test in UTC.

# SilkJS inspector

This package implements part of the [SilkJS inspector at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/inspector). The [native CLI](../silkjs_runtime/native.silk) registers `node:inspector`, `node:inspector/promises` and the `node:vm` API, including their bare names. The default CLI does not register these extensions.

Use only trusted scripts. Expressions execute in the application VM with access to the host's available globals and capabilities. The context API supplies bindings to expressions and functions. It offers no isolation from the application or operating system. The native CLI can open a debugger listener. Treat access to the endpoint as permission to execute code. It defaults to 127.0.0.1. Embedders must explicitly set `Inspector.allowTransport` for this capability.

## Remote debugging

Use `silkjs-native --inspect-brk=127.0.0.1:0 app.cjs` to publish a WebSocket URL on stderr, wait for a client and stop before the first executable statement. `--inspect-wait` waits for `Runtime.runIfWaitingForDebugger` without requesting that stop. `--inspect` starts immediately. The CLI also accepts `--inspect-port` and `--no-inspect` and reads the corresponding NODE_OPTIONS. Workers inherit the options without starting listeners.

The [transport](transport.silk) runs discovery, WebSocket framing and ping handling on separate threads. Up to 16 clients can connect. Incoming messages are capped at 4 MiB per message, with 16 MiB and 4,096 entries per direction across clients. A paused VM pumps the same commands synchronously. While the guest is running, commands wait for an event loop turn. The inspector timer is unreferenced. A standalone invocation of `inspector.open()` cannot retroactively insert step locations into a script already compiled without the CLI debugger flags.

## Using a session

After [preparing the native libraries](../silkjs_native/), run from this directory.

~~~sh
(cd ../silkjs_runtime && silk build --target silkjs-native --backend=direct -O3)
exe=../silkjs_runtime/.silk-cache/out/silkjs-native
"$exe" --input-type=module -e '
  import { Session } from "node:inspector/promises"
  const session = new Session()
  session.connect()
  const response = await session.post("Runtime.evaluate", { expression: "21 * 2" })
  console.log(response.result.value)
  session.disconnect()
'
python3 tests.py "$exe" --upstream ../../modules/silkjs/modules/runtime/tests
~~~

For embedding, add the three `Builtin` records in [native.silk](../silkjs_runtime/native.silk) to the array passed to `Runtime.buildWithBuiltins`. Initialize one `Inspector.make(allocator)` per runtime. Include `{ inspector.HOST, &mut instance }` among the extensions on every turn. The [provider](lib.silk) depends on the Silk JS engine and standard library. The [JS bindings](bootstrap.silk) use the runtime's EventEmitter, collections, promises and Buffer implementations. No additional compiler link flags are required. URL patterns use the built-in Silk regular-expression engine.

## Supported behavior

- `Profiler.enable`, `setSamplingInterval`, `start` and `stop` use the engine's bounded CPU recorder. One session can own it at a time. Sampling observes instruction dispatch and accounts for long native calls under their caller. A session releases its recording on disable or disconnect. Samples can miss short calls between observations.
- Heap sampling records VM object slots and native buffer capacity at deterministic byte intervals. It exposes a bounded event journal and call tree. Tracking groups live slots by allocation interval. IDs follow objects and buffers across captures and change on slot reuse. Other node kinds have snapshot-local IDs. The native host requests a deferred reachability trace for `HeapProfiler.collectGarbage`. It cannot reclaim storage while extensions may hold unregistered values. Allocation traces in tracking snapshots are still incomplete.
- `HeapProfiler.takeHeapSnapshot` captures the live VM and publishes DevTools JSON in chunks of up to 65,536 code units. Set `reportProgress` for progress notifications. `Runtime.queryObjects` walks stored prototype links and returns a session handle for the matching array. Synchronous captures include local slots and receivers conservatively. They cannot include values held exclusively in an unregistered native extension.

- Callback and promise sessions support connection, disconnection, command validation, session-local object IDs, pending promise cancellation, named notifications and `inspectorNotification`. Calls through `inspector.console` forward to the ordinary console and emit `Runtime.consoleAPICalled`.
- Runtime commands include enable, disable, evaluate, callFunctionOn, awaitPromise, getProperties, releaseObject and releaseObjectGroup. The provider reports special numeric values, BigInt, exceptions and object previews. Property inspection reads own descriptors and skips proxy targets. By-value serialization rejects cycles and accessors.
- The [compiler](../silkjs/bytecode.silk) emits pause markers only for scripts compiled with debugging enabled. The [VM](../silkjs/runtime.silk) snapshots initialized local slots without running getters. During a pause, listeners can inspect the top frame. Expressions evaluated through `Debugger.evaluateOnCallFrame` use live lexical slots. Writes to mutable bindings survive resume and closures created by a debugger expression can retain those slots. In-process pauses resume after listeners return. Remote pauses also wait for the debugging client. The [session example](session.mjs) covers a direct debugger statement, nested requests, repeated stops, disable and disconnection.
- Debugger commands cover enable, disable, getScriptSource, evaluateOnCallFrame, resume, pause requests, setting and removing breakpoints, skipping pauses and disabling breakpoints. Source metadata includes SHA-256, UTF-16 locations and per-binding context IDs. Entry scripts and ESM modules support explicit debugger statements. Dynamically bound Script and compileFunction bodies also expose declarations, expressions, returns and throws. Sessions can query possible stops in a source range, step into, over or out of calls and skip matching scripts with blackbox patterns. URL, URL-regex, hash and script-ID breakpoints accept conditions evaluated in the active frame.
- `node:vm` supports scripts and compiled functions with live context bindings and signed diagnostic offsets. `util.getCallSites` and lazy error stacks retain compiled source identity, including late-loaded CommonJS files. Changing `Error.prepareStackTrace` before the first read changes the formatter. `Error.stackTraceLimit` applies when the error is created.
- A cached-data Buffer carries a versioned digest over the source, code kind, parameters and parser allocation hints. A fresh process validates the hints and still parses the supplied source. No guest bytes become executable instructions. Matching in-process consumers can reuse a compiled closure from a bounded cache. Scope, offsets and dynamic import callbacks belong to the consumer.
- `--experimental-vm-modules` enables `SourceTextModule` and `SyntheticModule`. The parser records module dependencies and import attributes. The linker handles cycles, live bindings and re-exports. Evaluation supports top-level await, import metadata, dynamic callbacks, timeouts and SIGINT.

## Scope and tests

The runtime retains loaded script text, compiled debugger expressions, contexts and code caches until VM teardown. Session handles can be released independently. VM contexts persist assignments and share some runtime intrinsics with the default context. Full realm isolation and multi-frame scope-chain traversal are incomplete. The restrictions on evaluation described below provide no isolation.

The native worker host supports worker sessions connecting to the main thread, NodeWorker attach, message forwarding, startup pause, release and detach. Sessions execute in the target VM. Commands and responses cross the existing worker mailbox. Busy workers can delay delivery until they yield.

Other gaps include async stack traces, automatic console interception and the remaining CDP domains. The native host publishes bootstrap source fragments when debugging begins and publishes lazy builtin factories as they load. These source records support retrieval and hashing. They do not remap the shared bootstrap’s executable breakpoint locations.

[tests.py](tests.py) verifies the SHA-256 digest of each supplied upstream fixture. It runs inspector-profiles-smoke.cjs unchanged with a higher guest instruction limit for full graph traversal. It runs inspector-smoke.cjs unchanged, including context publication, cache restoration, breakpoint binding, nested evaluation, routing, startup pause and detach. It also runs inspector-builtin-source-smoke.cjs unchanged, exercising CommonJS builtin loading and source retrieval. Without `--upstream` the local session and VM binding tests run. The native CLI matrix accepts `SILKJS_RUNTIME_TESTS` to include the upstream checks, including VM cache, diagnostic, module, interruption and error-stack consumers. The startup, transport and external WebSocket tests cover worker inheritance, UTF-16 source columns, discovery, protocol errors, large messages, ping while paused or busy, live lexical mutation and stepping. Both ends of the external WebSocket test use the supplied native executable.

Restricted evaluation in `Runtime.evaluate`, `Debugger.evaluateOnCallFrame`
and `Runtime.callFunctionOn` checks executed instructions and native calls.
It can read live sandbox bindings, call a getter, use lexical `eval` and
write to temporary arrays and objects. Assigning to existing objects or
captured slots, proxy dispatch and unclassified host calls abort evaluation
before the operation. The caller receives ordinary guest exceptions separately.
Use trusted expressions as described above. This check does not isolate the VM.

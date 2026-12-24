# Test262 runner

The standalone Silk command ports the selection, metadata, execution and reporting paths in SilkJS's `run_test262.silk`. It depends on the local [silkjs](../silkjs) package. Test execution uses that package's parser, bytecode linker, VM, promise operations and typed array host. The runner needs no Node executable or QuickJS library.

## Run

Build from this directory and point the binary at a Test262 checkout.

```sh
silk build --backend=direct -O3
runner="$PWD/.silk-cache/out/run-test262"
"$runner" -q -T 1 -n -v -a -f /path/to/test262/test/language/expressions/addition/S11.6.1_A2.1_T1.js
"$runner" -q -T 2 -n -v -d /path/to/test262/test/language/expressions/addition
"$runner" -N prepared-script.js
```

Use `-c` for configuration files, `-x` for exclusion lists, `-e` for an existing known-error file, `-E` to rerun only its entries, and `-u` to replace that file. List and configuration paths are relative to their containing files. Numeric ordering uses exact path bytes to break ties. Serial execution supports `-r -` and `-r filename` for the detailed report. Use `-v` in automation. The upstream exit status without verbose error accounting can be zero even when a suite reports failures. Prepared scripts use `-N` or `--test262-harness` and omit the test harness.

Each worker caches its most recent compiled harness. It compares include bytes in order and forks unlinked bytecode into a separate allocator per strict or sloppy variant. Every variant starts with fresh globals and a private queue of promise jobs. The worker count can be set with `-T` or `-j`. Set `SILK_TEST262_LEDGER=1` to report worker and runtime counts plus any allocations remaining after variant teardown. The `-m` tables measure VM object counts and requested bytes. They exclude the shared runner configuration and cached harnesses.

## Verify

```sh
for backend in direct llvm; do
  silk build --backend="$backend" -O3
  python3 check.py .silk-cache/out/run-test262
done
```

Pass `--test262 /path/to/test262` to also run six arithmetic scripts and 23 built-in method descriptor scripts against the checkout's original harness. The corpus revision used for this sample was `d53ebc8b1931d9f1541e43d59650776e4b766248`. Adding `--baseline /path/to/earlier-runner` measures alternating pairs of 180 variants per process. This comparison measures repeated use of one harness.

The upstream process acceptance suite uses an independently built reference. Set `quickjs` to a checkout of [bellard/quickjs at 7d1c13c5](https://github.com/bellard/quickjs/tree/7d1c13c5d8f8c6b32893786ed35cdcebd88194d2). The published release with the same date has different CLI behavior.

```sh
make -C "$quickjs" run-test262
engine=../../modules/silkjs/modules/engine
for backend in direct llvm; do
  silk build --backend="$backend" -O3
  python3 "$engine/scripts/verify_test262_runner.py" \
    --source "$quickjs" --reference "$quickjs/run-test262" \
    --native .silk-cache/out/run-test262 --output ".silk-cache/verify-$backend"
done
```

The 112 scenarios cover runner behavior including harness order, deliberate errors, JSON and module resolution, async completion, report contents, allocation growth and worker isolation. Native methods expose configurable, non-enumerable `length` and `name` fields. Some prototype methods still share native dispatch names across types. The runner resolves literal dynamic imports from its preloaded graph. Harness sources share a script unit and publish their declarations to the global object. The host provides script evaluation, buffer detachment, code point ranges, collection at a VM turn boundary, agents, created realms and `IsHTMLDDA`. `$262.IsHTMLDDA` is a function marked with the engine's HTMLDDA flag that returns null. `AbstractModuleSource` is not provided.

Each realm has the engine's Map, Set, WeakMap, WeakSet, WeakRef, FinalizationRegistry and native Atomics. A variant may run 4,000,000,000 VM steps before it fails with `VM execution limit exceeded`.

### Agents

`$262.agent.start` runs its script on a new thread in its own VM, forked from the same host image. The main realm and its agents share one Atomics wait queue, so `Atomics.wait` and `Atomics.notify` work across them. `broadcast` passes a lease on the SharedArrayBuffer's backing store, never a copy. It blocks until every live agent has taken the message, as in `run-test262.c`. Reports are queued as text. When the variant ends, the host stops its agents, cancels their waits and joins every thread before its VM is destroyed. Builds use the `silkjsNativePrelude` configuration for the native wait queue.

### Realms

`$262.createRealm()` returns a new `$262` whose `global` is a fresh global object. `evalScript` in that realm resolves and declares globals there, and so do functions it creates and its own `Function` constructor. Each created realm has its own native intrinsics (`VM.createRealm`): `Array`, `Object.prototype`, `Function.prototype`, `RegExp`, the error constructors and the other built-ins written in Silk are distinct per realm. Objects, arrays, patterns and function prototypes made in a realm inherit from that realm's intrinsics, built-ins run in their own realm, and errors they raise are objects of that realm. `Reflect`, `Intl` and the built-ins defined by the JavaScript preludes (Map, Set, Promise, typed arrays, DataView, iterator helpers, DisposableStack), like the iterator and generator prototypes, are still shared by all realms. The errors they throw belong to the main realm.

## Full corpus

[corpus.py](corpus.py) runs a whole configuration in serial chunks on several processes. It bisects a chunk that crashes, hangs or aborts on a harness error down to the single test and counts that test as failing, then continues. Each process is limited to 4 GiB of address space. It prints a table by directory and writes every test's status to JSON. `--diff` compares two result files and exits nonzero if any test that passed no longer does.

```sh
mkdir run && cd run
ln -s /path/to/test262 test262
cp "$quickjs/test262.conf" .
python3 ../corpus.py ../.silk-cache/out/run-test262 -c test262.conf -o after.json -j 3
python3 ../corpus.py --diff before.json after.json
```

On Linux x86-64 with the pinned corpus and QuickJS's unmodified `test262.conf`, release 687 and LLVM -O3, the runner executes 52,623 tests: 38,957 pass, 13,654 fail and 11 crash, with 901 skipped by feature and 47 excluded. The original Silk engine passes all but 19 of 52,666. Before agents and these host changes the runner stopped at the first Atomics test. Run in isolated chunks, it passed 36,124.

The command follows QuickJS's runner interface and help text. See [LICENSE.quickjs](LICENSE.quickjs).

## Built-ins sweep

[builtins.py](builtins.py) runs every directory of `test/built-ins` and
`test/intl402` with the feature list and exclusions of the pinned QuickJS
`test262.conf`. The original SilkJS engine passes that configuration with
19 known failures across the whole corpus, so each failure here is a gap
in the port.

```sh
silk build --backend=llvm -O3
python3 builtins.py .silk-cache/out/run-test262 --test262 "$TEST262" --quickjs "$quickjs" --failures failures.txt
```

At Test262 `d53ebc8b` the sweep executes 26,855 files and 9,868 fail.
Temporal accounts for 6,619 of them and the rest of Intl for another 1,078. The host
installs the engine's Map, Set, WeakMap, WeakSet, WeakRef and
FinalizationRegistry and the [Iterator prelude](../silkjs/prelude/iterator.js).
Those eight directories and Iterator pass except for cross-realm cases
and two `newTarget.prototype` fallbacks.

## Dates

Use the [Date feature configuration](date.conf) with an unmodified Test262
checkout at `d53ebc8b1931d9f1541e43d59650776e4b766248`. From this directory
run the following with `TEST262` pointing at the checkout.

```sh
for backend in direct llvm; do
  silk build --backend="$backend" -O3 --cfg allocChecks
  TZ=UTC .silk-cache/out/run-test262 -c date.conf -q -T 1 -n -v -d "$TEST262/test/built-ins/Date"
done
```

Both backends passed all 583 enabled files. The configuration skips eight
Temporal and three cross-realm files. The [separate runtime suite](../silkjs/date_check.py)
also compares behavior under two non-UTC timezones with Node 24.

## Object and Reflect

From this directory, run the following in Bash with `TEST262` pointing at
the same checkout used for Date. The configuration enables Proxy and
Symbol features. The command selects the entire Reflect directory and
nine Object method directories.

```bash
root="$TEST262/test/built-ins"
options=(-c object.conf -q -T 1 -n -v -d "$root/Reflect")
for method in fromEntries getOwnPropertyDescriptors getPrototypeOf hasOwn is isExtensible keys preventExtensions setPrototypeOf; do
  options+=(-d "$root/Object/$method")
done
for backend in direct llvm; do
  silk build --backend="$backend" -O3 --cfg allocChecks
  .silk-cache/out/run-test262 "${options[@]}"
done
```

Direct and LLVM passed all 467 files without skips, including 153 Reflect
and 314 Object files. The [runtime differential](../silkjs/object_check.py)
also compares 40 Object and Reflect records, 174 Array records and 16
original SilkJS assertions against Node 24.

### Array length

The same pin and feature configuration cover the Array length directory.
Run this separately from the Object and Reflect selection.

```sh
for backend in direct llvm; do
  silk build --backend="$backend" -O3 --cfg allocChecks
  .silk-cache/out/run-test262 -c object.conf -q -T 1 -v -d "$TEST262/test/built-ins/Array/length"
done
```

Both backends passed all 29 enabled files. The remaining file,
`define-own-prop-length-overflow-realm.js`, requires a separate realm.

# Test262 runner

The standalone Vel command ports the selection, metadata, execution and reporting paths in SilkJS's `run_test262.silk`. It depends on the local [silkjs](../silkjs) package. Test execution uses that package's parser, bytecode linker, VM, promise operations and typed array host. The runner needs no Node executable or QuickJS library.

## Run

Build from this directory and point the binary at a Test262 checkout.

```sh
vel build --backend=direct -O3
runner="$PWD/.vel-cache/out/run-test262"
"$runner" -q -T 1 -n -v -a -f /path/to/test262/test/language/expressions/addition/S11.6.1_A2.1_T1.js
"$runner" -q -T 2 -n -v -d /path/to/test262/test/language/expressions/addition
"$runner" -N prepared-script.js
```

Use `-c` for configuration files, `-x` for exclusion lists, `-e` for an existing known-error file, `-E` to rerun only its entries, and `-u` to replace that file. List and configuration paths are relative to their containing files. Numeric ordering uses exact path bytes to break ties. Serial execution supports `-r -` and `-r filename` for the detailed report. Use `-v` in automation. The upstream exit status without verbose error accounting can be zero even when a suite reports failures. Prepared scripts use `-N` or `--test262-harness` and omit the test harness.

Each worker caches its most recent compiled harness. It compares include bytes in order and forks unlinked bytecode into a separate allocator per strict or sloppy variant. Every variant starts with fresh globals and a private queue of promise jobs. The worker count can be set with `-T` or `-j`. Set `SILK_TEST262_LEDGER=1` to report worker and runtime counts plus any allocations remaining after variant teardown. The `-m` tables measure VM object counts and requested bytes. They exclude the shared runner configuration and cached harnesses.

## Verify

```sh
for backend in direct llvm; do
  vel build --backend="$backend" -O3
  python3 check.py .vel-cache/out/run-test262
done
```

Pass `--test262 /path/to/test262` to also run six arithmetic scripts and 23 built-in method descriptor scripts against the checkout's original harness. The corpus revision used for this sample was `d53ebc8b1931d9f1541e43d59650776e4b766248`. Adding `--baseline /path/to/earlier-runner` measures alternating pairs of 180 variants per process. This comparison measures repeated use of one harness.

The upstream process acceptance suite uses an independently built reference. Set `quickjs` to a checkout of [bellard/quickjs at 7d1c13c5](https://github.com/bellard/quickjs/tree/7d1c13c5d8f8c6b32893786ed35cdcebd88194d2). The published release with the same date has different CLI behavior.

```sh
make -C "$quickjs" run-test262
engine=../../modules/silkjs/modules/engine
for backend in direct llvm; do
  vel build --backend="$backend" -O3
  python3 "$engine/scripts/verify_test262_runner.py" \
    --source "$quickjs" --reference "$quickjs/run-test262" \
    --native .vel-cache/out/run-test262 --output ".vel-cache/verify-$backend"
done
```

The 112 scenarios cover runner behavior including harness order, deliberate errors, JSON and module resolution, async completion, report contents, allocation growth and worker isolation. Full Test262 conformance remains open. Native methods expose configurable, non-enumerable `length` and `name` fields. Some prototype methods still share native dispatch names across types. Other built-in descriptors and asynchronous scheduling remain partial. The runner resolves literal dynamic imports from its preloaded graph. Harness sources share a script unit and publish their declarations to the global object. The host provides script evaluation, buffer detachment, code point ranges, collection at a VM turn boundary, and agent timing. Separate realms, HTMLDDA, agent threads, cross-agent broadcasts and blocking atomics remain incomplete.

The command follows QuickJS's runner interface and help text. See [LICENSE.quickjs](LICENSE.quickjs).

## Built-ins sweep

[builtins.py](builtins.py) runs every directory of `test/built-ins` and
`test/intl402` with the feature list and exclusions of the pinned QuickJS
`test262.conf`. The original SilkJS engine passes that configuration with
19 known failures across the whole corpus, so each failure here is a gap
in the port.

```sh
vel build --backend=llvm -O3
python3 builtins.py .vel-cache/out/run-test262 --test262 "$TEST262" --quickjs "$quickjs" --failures failures.txt
```

At Test262 `d53ebc8b` the sweep executes 26,715 files and 10,051 fail.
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
  vel build --backend="$backend" -O3 --cfg allocChecks
  TZ=UTC .vel-cache/out/run-test262 -c date.conf -q -T 1 -n -v -d "$TEST262/test/built-ins/Date"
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
  vel build --backend="$backend" -O3 --cfg allocChecks
  .vel-cache/out/run-test262 "${options[@]}"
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
  vel build --backend="$backend" -O3 --cfg allocChecks
  .vel-cache/out/run-test262 -c object.conf -q -T 1 -v -d "$TEST262/test/built-ins/Array/length"
done
```

Both backends passed all 29 enabled files. The remaining file,
`define-own-prop-length-overflow-realm.js`, requires a separate realm.

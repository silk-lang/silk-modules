# Verification of the Vel migration

The [source inventory](README.md) and [checked test mappings](TESTS.md) use
Silk modules `f87d615`. The reference Vel modules checkout is `87ca37a`.
These results are for Linux x86-64 with Vel `ef866bb`. They measure specific
inputs and leave the remaining subsystem work in the inventory open.

## Builds and tests

| Area | Checks | Result |
|---|---|---|
| Compiler | Two successive self-hosted binaries, 398 Vel frontend and 278 C frontend tests, 30 runtime module cases | Binaries byte-identical and tests passed |
| Modules at `892fdbf` | 28 suites on Direct and LLVM at both `-O0` and `-O3` | 112 runs passed |
| Optional integrations at `892fdbf` | Nine root targets and 19 package applications, same four configurations with allocation checks | 112 runs passed |
| Package boundaries | External consumer, package aliases, shared types, compile from plan, rejection of cycles and conflicting roots | Passed |
| Layout | Both backends, unchanged 0.02 px comparison tolerance | 710/710 spec fixtures, 1,027/1,027 restore checks, 240/240 generated updates, 98/98 UI workloads |
| Browser layout | All 317 Chromium references retained | 302 matches with default settings, 315 with the upstream font settings |
| Loom | Real Chromium DOM, hydration, 87 template comparisons, virtual lists, focus, Canvas, keyboard and pointer | Both WebAssembly backends passed |
| Graphics | 177 named upstream vector tests mapped to Vel checks | Both backends passed, including allocation checks |
| CSS compiler | Seven stylesheets compared with the upstream JavaScript package | Diagnostics matched. Direct and LLVM produced identical VCS bytes |
| Font VARC | 45 parser cases, two glyph extent checks and four fonts | Both backends passed. Eight pinned rendering hashes matched on Direct |

The two remaining browser differences with the upstream font concern an
absolutely positioned grid item and the baseline of mixed text. See the
[layout harness](../layout/harness/README.md) for the precise cases.
Hardware-specific behavior outside this host remains unverified. WebGPU
checks on this machine used software Vulkan. Windows, macOS and physical
GPU paths need separate runs.

## Reproduction

Put the matching Vel compiler on the path, with this checkout adjacent to
the pinned Silk modules checkout. Run from the Vel modules root.

```sh
vel task check all both
vel task optimized all both
vel task packages
python3 porting/check_workspace.py
sh tools/check-integrations --list
```

For the optional matrix install the [native dependencies](../silkjs_native/),
[compression libraries](../native_compression/), [SQLite](../silkjs_sqlite/)
and [nghttp2](../silkjs_http2/) first. The browser checks require Chromium,
Playwright, Node and a WebAssembly linker. Use `CHROMIUM` or `WASM_LD` for
non-default executable locations.

```sh
sh tools/check-integrations both
for backend in direct llvm; do
  sh loom/check browser "$backend"
  sh ui_js/packages/compiler/check.sh "$backend"
done
node ui_js/packages/compiler/compare.mjs ../modules
python3 fonts/parse_harness/suite_tests.py ../modules/lib/fonts
```

## Performance limits

The [paired runtime results](../benchmarks/README.md) use the same compiler
for the starting and expanded Vel modules. The 26 measured medians are
lower. No global performance guarantee follows from this set. Several
focused measurements have small positive deltas. The most significant
known gap against Silk is React mount and streaming in the JavaScript VM.

The proposed change to link identifier sites during scope discovery was
left out of the implementation. Although it reduced isolated resolver CPU
by about 13%, two same-core trials showed small increases in LLVM whole-job
medians. The added binding and allocation-failure checks run against the
unchanged resolver.

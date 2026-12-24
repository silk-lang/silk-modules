# SVG automation

Run `silk task svg help` at the repository root. Unless indicated otherwise
the [dispatcher](tasks.silk) accepts a final `direct`, `llvm` or `both`.
It defaults to `check both`.

| Command after `silk task svg` | Coverage |
| --- | --- |
| `check` | Optimized renderer tests and the local command-line smoke suite |
| `unit` | Geometry, rendering, text, animation and XML compatibility tests |
| `render` | Compile and test the [file-based renderer](render_harness/README.md) with Python 3 |
| `oracle` | Match the reviewed manifests in a sibling `../modules` checkout and write `build/svg-manifest-BACKEND.json` |
| `gpu` | Run [WebGPU scene tests](gpu/README.md) after `silk task graphics prepare` with a Vulkan adapter |
| `xml` | Download the SHA-256-pinned W3C suite, check the selected XML cases and write `build/xml-BACKEND.json` |
| `xml-offline` | Repeat the XML checks using only the verified cache |
| `build-wasm` | Compile the browser guest, requiring wasm-ld for LLVM |
| `wasm` | Also compare Wasm and native output through [the Node runner](wasm/README.md) |
| `bench` | Run the existing SVG benchmark with its output checks |

The Linux checks exercised 421 geometry and document cases, 90 text
references, 131 animation and extended cases and 663 reviewed manifest
images on each backend. The W3C run passed all 1,899 selected tests.
The [selection policy](xml_compatibility/README.md) excludes earlier
editions, optional errors, namespace-unaware cases, XML 1.1 and certain
external entities. The CLI smoke tests do not require external fixtures.

## Original Silk comparison

These scripts compare with the original renderer in a modules checkout at
`../modules`, or at `../../modules` from a worktree. Build its harness with
`$ORIGINAL_SILK build --manifest-path lib/svg/svg-render-test-harness/silk.toml --release`
and its timer with `$ORIGINAL_SILK build --manifest-path lib/svg/modules/bench/silk.toml --release`.

| Command | Coverage |
| --- | --- |
| `python3 svg/render_harness/differential.py` | Local manifests against the original Silk oracle |
| `... differential.py --corpus resvg/crates/resvg/tests/tests --depth 2` | resvg at the pinned revision |
| `... differential.py --corpus w3c/svg` | W3C SVG 1.1 test suite 20110816 |
| `python3 svg/render_harness/bench_compare.py --samples 3 --iterations 3` | Stage timing for the original Silk and both Silk backends |

The corpus pins are in the modules file
`lib/svg/modules/tests/suites.lock.json`. Fetch resvg at that revision with
`git fetch --depth 1 https://github.com/linebender/resvg 91455ee06d08ac2bfeab2b035ed2cfbfd0a68614`
in an empty repository, then check out `FETCH_HEAD`. The last run had 22
visible differences on the local manifests, 99 on resvg and 66 on W3C.
Silk LLVM took 1.03 to 2.20 times the original Silk time per workload. The
[README](README.md#silk-oracle-and-timing) has the full tables.

## Bootstrap

`silk task svg bootstrap` builds both native conformance dependencies.
Use `install-lexbor` or `install-xerces` individually, or append
`--offline` to any of these commands to use cached source archives.
[The installer](bootstrap/install.py) pins the original revisions and
verifies the SHA-256 of every archive, extracting a fresh source tree
for each build. It requires Python with tarfile data filtering, curl,
CMake and C/C++ toolchains. `CMAKE` selects the executable and
`CMAKE_BUILD_PARALLEL_LEVEL` selects the build parallelism (default 2).

Lexbor's include files and library are under `build/svg/bootstrap/lexbor`.
Xerces-C 3.3.0 uses the platform transcoder, in-memory messages and no
network access. Its validator is `build/svg/bootstrap/xerces/bin/SAX2Count`.
The build checks a two-element XML 1.1 document. Both tools were built on
Linux. Windows and macOS bootstrap paths still need native validation.

The task set covers local verification. Upstream IDNA regeneration,
external corpus curation, all fixture generators, cross-engine timing
reports and CI machine provisioning remain open.

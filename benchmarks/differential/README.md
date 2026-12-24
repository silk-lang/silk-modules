# Differential benchmarks against the original Silk

The port is done when every subsystem matches the original Silk's features and runs at a
similar speed. This folder measures the second half. Each subsystem has a
suite that builds the Silk original from a `silk-lang/modules` checkout and
the Silk port on both backends, runs the same workload on all three, and
records the results in [RESULTS.md](RESULTS.md).

## Running

You need `silk` (the release pinned in `.github/workflows/ci.yml`), the original
Silk, Python 3, and a checkout of `silk-lang/modules` next to this one (or pass
`--modules`). `sh tools/install-original-silk.sh` installs the original version
that the modules pin to `~/.silk-original`. Set `ORIGINAL_SILK` to use another copy.

```sh
python3 benchmarks/differential/run.py --list          # subsystems
python3 benchmarks/differential/run.py crdt fonts      # some subsystems
python3 benchmarks/differential/run.py all --cpu 2     # everything, pinned
python3 benchmarks/differential/run.py svg --quick --rounds 3 --no-write
python3 benchmarks/differential/run.py --render        # rebuild RESULTS.md
```

Each run writes `results/<subsystem>.json` and rebuilds `RESULTS.md` from all
result files, so a thread working on one subsystem refreshes only its own
section. Commit the JSON and RESULTS.md together. Builds go to
`build/differential/<subsystem>` and are reused; delete that folder after
changing the compiler or the original Silk checkout.

Measure on a quiet machine. Parallel builds or other benchmarks on the same
cores move the numbers by tens of percent. `--cpu N` pins every measured
process to one logical CPU.

## Method

* Builds are optimized the same way on both sides. The original Silk compiles optimized
  executables for ThinLTO, so Silk LLVM builds use `-O3 -flto=thin`
  (`optimize_flags` in harness.py); Silk Direct uses `-O3`. Results recorded
  before Dec 17, 2026 used `-O3` alone for LLVM (gfx used full `-flto`).
* Every workload runs once on each program as a warmup, then for `--rounds`
  rounds (default 9). Each round runs the original Silk, Silk Direct and Silk LLVM, with the
  starting program rotated each round.
* Each run must report the same check value (a checksum, a count or an
  output digest) on all three programs, and the expected value when the suite
  knows it. Any mismatch fails the workload instead of timing it.
* The table reports the median. When a program prints its own timing (for
  example the time around a loop, without startup), that is the reported
  metric; otherwise process CPU time (user plus system) is used. Peak RSS
  comes from one extra run per program.
* A ratio is the median of the per-round Silk/original ratios, with the middle half
  in brackets. Pairing within a round cancels most slow drift on the host.
* Status uses the better Silk backend: faster at or below 0.95×, similar up to
  1.10×, slower above. Those bands are the bar for "similar performance".
* A workload that cannot run is listed under "Not run" with the reason, such
  as a Silk feature gap, a missing original Silk program, or a missing prerequisite. A
  Silk feature gap shows up there until it is fixed, then the workload is
  measured automatically.

## Subsystems

| Suite | Covers | Prerequisites beyond silk, silk and the modules checkout |
|---|---|---|
| `crdt` | Seeded editor: typing, remote apply, checkout, text, spans, save and load | none |
| `fonts` | Shaping corpora and fixture fonts through the shape bench tools | downloads the upstream test fonts when reachable |
| `svg` | Parse and rasterize workloads, pixel-compared | none |
| `graphics` | Vector scenes with the original Silk's six RGBA digests | none |
| `codec` | JPEG decode and encode | none |
| `gfx` | 3D picking | none |
| `gpu` | WebGPU wrapper on software Vulkan | `sh gpu/prepare.sh`, Lavapipe (`mesa-vulkan-drivers`) |
| `silkjs_engine` | Macro programs, V8 benchmark suite, Object paths, microbench | builds the original Silk's engine (about 7 minutes) |
| `silkjs_react` | React mount and streaming | the pinned React bundle from the modules checkout |
| `silkjs_runtime` | Cold start and 30 Node API workloads | Original Silk runtime build (Clang 22, about 15 minutes, 8 GB), `silkjs_native/prepare.py`, `silkjs_http2/prepare.sh`, libzstd, libbrotli, zlib, libsqlite3 dev packages |
| `silkjs_http` | HTTP/1 parser, 500,000 messages | none |
| `silkjs_wasi` | Embedded engine natively and as WASI guests | Zig (for the Silk WASI link), Node 24 |
| `silkjs_pm` | Offline installs from `file:` dependencies | as `silkjs_runtime` |
| `compression` | gzip, deflate, brotli, zstd, CRC through the runtimes | as `silkjs_runtime` |
| `sqlite` | Inserts, selects and exec through the runtimes | as `silkjs_runtime` |
| `silkui` | ui-bench scenarios, stylesheet scenarios included, and text mounting | `fonts` suite downloads for the text rows; node, to recompile the original Silk's stale `.sheet` fixtures |
| `xbench` | xbench cpu scenes: `silk-direct` against [silk-direct](../../silkui/xbench/) | node; Dawn for the original Silk build (set `SILK_ARCHIVE_MIRROR` if the original Silk cannot download it); `libwayland-dev`, `libxkbcommon-dev`, `wayland-protocols` |
| `loom` | Declarative view benchmarks | none |
| `ui_chat` | Chat scene style and layout | none |
| `ui_web` | Web benchmark entry, native profile | none |
| `ui_js` | UI driven from JavaScript | currently all rows are listed as not run |
| `layout_css` | Layout and cascade | currently all rows are listed as not run |

## Adding a workload

Add or extend `suites/<name>.py`. A suite sets `TITLE`, optionally `ABOUT`
(shown above its table), and defines `cases(ctx)`, which yields
`harness.Case` objects, or `(name, reason)` tuples for workloads that cannot
run here.

```python
from harness import Case, Program

TITLE = "Example"

def parse(stdout, stderr):
    # Return (check, metrics). check must agree across all programs.
    checksum, ns = stdout.split()
    return checksum, {"loop_ms": int(ns) / 1e6}

def cases(ctx):
    silk_src = ctx.silk_copy("lib/example")              # copy, never edit the checkout
    programs = {"silk": Program([ctx.silk_build(silk_src / "lib/example/bench", "example-bench")])}
    for backend in ctx.backends:
        programs[backend] = Program([ctx.silk_file("example/bench.silk", backend)])
    yield Case("example loop", programs, parse, primary="loop_ms")
```

`ctx.silk_target(package_dir, target, backend)` builds a `silk build --target`
instead. A program that reports several workloads in one run passes
`rows=[(row name, metric, unit), ...]` and gets one table line per row from
the same runs. Patch copied the original Silk sources with `harness.patch_text`, which
fails if the upstream text has drifted.

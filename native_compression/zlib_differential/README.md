# zlib differential workload

Run from the checkout root with Silk, Python 3, a C compiler, ar, zlib
development headers and the [streaming libraries](../README.md).

```sh
python3 native_compression/zlib_differential/check.py
python3 native_compression/zlib_differential/check.py --backend llvm --crc
python3 native_compression/zlib_differential/check.py --backend llvm --full /path/to/large.bin --rounds 5
```

The first command checks direct and LLVM builds. It runs 60 fixed
deflate/inflate pairs per backend against the upstream `zref.c`, including
resets, raw dictionaries, parameter changes, five strategies, memory
levels 5–9 and partial, sync and full flush calls. Each comparison checks
status, input consumed, output written and actual bytes. Decoded streams
must recover the original input. The references and Silk streaming wrapper
use the host's zlib, tested with 1.3.1. This verifies adapter behavior.
Node's separate Chromium zlib build and its hash selection remain open.

The quick pass exercises all 96 codec workload combinations on 32 KiB
samples. Use `--full` for the original 4 MiB text, JSON and random streams
plus up to 16 MiB of binary input starting at offset 1 MiB. The adapted
upstream benchmark alternates direct C and Silk calls and reports median
throughput after 1–16 rounds. Every streaming run uses 1024-byte input
chunks and 16 KiB output pages. `--crc` isolates the five checksum sizes
with three rounds of 256 MiB each. Quick timings are for smoke testing.

The optional [Checksum](../checksum.silk) provider selects libdeflate's
CPU-dispatched CRC-32 when installed and falls back to Silk's portable
`std.compress` implementation. It retains the library for the lifetime of
the provider. Use `Checksum.open(a)` once per worker, then call
`crc32(bytes)` or `crc32Update(previous, bytes)` on successive chunks.
Tests verify 257 input lengths with a nonzero seed against the portable
implementation and compare the complete workloads to zlib.

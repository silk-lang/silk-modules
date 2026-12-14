# Font parser differential harness

The standalone Vel CLI implements the directory and core table protocols in [Silk’s font dump specification](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/fonts/modules/parse/docs/dump-format.md). Build and run it from the repository root.

```sh
mkdir -p build
vel --root . --backend=direct -O3 -o build/font-parse-test-harness fonts/parse_harness/main.vel
build/font-parse-test-harness fonts/fixtures/NotoSans-Regular.subset.ttf
build/font-parse-test-harness --tables fonts/fixtures/Cantarell.subset.otf
build/font-parse-test-harness --metrics fonts/fixtures/NotoSansCJK.subset.otf
```

| Option | Records emitted |
| --- | --- |
| Default | Format 1. File and TTC headers, each sfnt directory in original order, and per-tag lookup availability. |
| `--tables` | Format 2. Directory fields plus `head`, `maxp`, `MAXP`, `cmap`, `DMAP`, `hhea`, `HHEA`, `hmtx`, `HMTX`, `name`, `OS/2` and `post`. |
| `--metrics` | Vel’s `vel-metrics` extension to the directory protocol. Includes format 2’s non-cmap tables and adds `vhea`, `VHEA`, `vmtx` and `VMTX`. |

Output consists of LF-terminated key/value lines. Parse errors are part of the dump. A malformed collection face does not prevent later faces from being visited. The CLI exits with 0 for a complete dump including parse errors and 2 for usage or I/O failure. It buffers writes in 64 KiB chunks.

The core dump includes both stored metrics and derived probes, decoded Unicode and Mac Roman names, BCP-47 tags, cached and direct PostScript names, raw cmap records for formats 0, 2, 4, 6, 8, 10, 12, 13, 14 and 15, iterated mappings, independent lookups and subtable selection. Formats 2 and 8 have raw fields only, following the original reader. Formats 14 and 15 include both default and explicit Unicode variation mappings.

## Verification

```sh
python3 fonts/parse_harness/check.py
python3 fonts/parse_harness/check.py --build-reference ../modules/lib/fonts
python3 fonts/parse_harness/check.py --reference /path/to/silk/font-parse-test-harness
```

The first command needs only Python 3 and Vel. It builds direct and LLVM executables with `-O3` and compares their output to [frozen SHA-256 digests](expected.sha256). The other commands additionally compare each emitted byte against the corresponding observations from the original Silk executable. Set `VEL` and `SILKC` to select compilers. The source build copies the original packages to a temporary directory, builds them with Silk 0.1.0-dev.122 and removes them after the run. Use `--refresh` with a reference only when updating fixtures or the protocol.

The 86 fixtures include all bundled TTF and OTF subsets, TTCs with separate legacy and extended lists, truncated records, null offsets, duplicate tags, malformed names and format-specific cmap edge cases. Each backend emits 2,652 directory lines, 41,077 core-table lines and 28,973 metrics lines across the set.

The reference currently emits format 9. The checker selects only the declared table families, expands shared cmap references into the independent records expected by format 2, and preserves every generated field and handwritten observation within that scope. It rejects process failures, truncation and traversal-limit markers. The later graph and model protocols in formats 3 through 9 are still outside this comparison.

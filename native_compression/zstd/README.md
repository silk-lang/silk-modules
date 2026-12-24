# Zstandard command-line tools

The encoder and decoder port `silkjs/modules/zstd/tools/{cli,dcli}` using
the same [streaming ABI](sys.silk) as Silk's native compression provider.
Use a 64-bit Unix host with libzstd 1.5.7 and the development headers.

```sh
(cd native_compression/zstd/cli && ZIN=/tmp/data ZOUT=/tmp/data.zst ZPARAMS='100 3 201 1' silk run -O3)
(cd native_compression/zstd/dcli && ZIN=/tmp/data.zst ZOUT=/tmp/recovered silk run -O3)
cmp /tmp/data /tmp/recovered
python3 native_compression/zstd/check.py
```

Both commands accept file paths in `ZIN` and `ZOUT`, optional dictionary
path `ZDICT` and repetition count `ZREPEAT`. The output summary includes
CPU microseconds. Codec errors return 1, and I/O or invalid chunk sizes
return 2. Positive output chunk sizes prevent stalled writes.

* The encoder consumes pairs of numeric parameter IDs and values from
  `ZPARAMS`, separated by spaces or commas. Use `ZPLEDGE` for the expected
  frame length. `ZICHUNK=0` selects whole-input mode. Otherwise each
  `ZICHUNK` bytes forms a streaming call, `ZFLUSH` selects the flush
  interval and `ZLOOPS` repeats input within each frame. `ZOCHUNK` defaults
  to 16384. `ZRESET=1` resets sessions between frames, `ZDROP=k` clears
  the dictionary at zero-based frame k, and `ZMIDLOAD=1` records a
  dictionary reload attempt during the first frame. `ZTRACE` names
  the per-call trace file. All compressed frames go into one output.
* The decoder accepts `ZINCHUNK`, `ZOUTCHUNK` and `ZWLM` (maximum window
  log). When `ZTRACE` is set, the decoder prints call positions and
  return hints to stdout. Only the last repetition is saved. The output
  buffer grows as needed up to the original 4 GiB limit.

The check compiles the upstream C twins from `tests/ref` and exercises
both backends on 26 fixed cases, including empty input, training data,
flushes, pledges, parameter errors and multi-frame decoding. It compares
all bytes, exit statuses, complete call traces and summaries except CPU
time. For an additional direct comparison, run `$ORIGINAL_SILK build --release`
in both original tool packages and pass
`--original-dir ../modules/build/x86_64-unknown-linux-gnu/release` to the check.
The C fixtures reserve up to 6 GiB of virtual address space per decoder
process. The dictionary is the original SilkJS runtime records fixture.

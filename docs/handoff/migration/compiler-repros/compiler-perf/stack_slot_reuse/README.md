# No llvm.lifetime markers: every temporary gets its own stack slot

**Status on release 723 (2026-12-17): fixed for this repro.** Release 716 emits lifetime
markers for named locals. `eightTemporaries` now has a 264-byte frame, the same as clang's,
and `oneTemporary` has 232 bytes. The 1784-byte measurements below are from before 716.
Temporaries that the compiler makes itself are still unmarked: sret results, struct-literal
temporaries and copies. That is why css_layout's frames are still 1.5-2.5x the original Silk's. See
`../literal_temporaries` for the current repro and frame table.

The llvm backend emits no `llvm.lifetime.start`/`llvm.lifetime.end` (`--dump=llvm` of the
whole css_layout harness has none). Without them LLVM's stack coloring cannot share a slot
between temporaries whose lifetimes do not overlap, so a function's frame is the sum of its
address-taken temporaries. Inlining (and LTO) adds the callees' slots to the caller's frame.

`main.silk` has eight sequential blocks, each holding a 240-byte `Result` that dies at the end
of the block. `same.c` is the same shape in C.

    source /home/user/env.sh
    silk --backend=llvm -O2 --root . -o /tmp/ssr main.silk
    python3 /home/user/port/perf_tools/frames.py /tmp/ssr Temporaries
    clang -O2 -c -o /tmp/same.o same.c && python3 /home/user/port/perf_tools/frames.py /tmp/same.o
    clang -O2 -c -Xclang -disable-lifetime-markers -o /tmp/same.o same.c && python3 /home/user/port/perf_tools/frames.py /tmp/same.o

Frame of `eightTemporaries` (bytes):

| build | frame |
| --- | --- |
| Silk llvm -O2 | 1784 |
| Silk direct -O2 | 1880 |
| clang -O2 | 264 |
| clang -O2, lifetime markers disabled | 1896 |

## Effect on css_layout

Frames of the recursive layout functions, Silk llvm -O2 -flto=full against the original Silk release:

| function | Silk | Original Silk |
| --- | --- | --- |
| engine.compute | 18888 | 13672 |
| layoutBlockPassWith | 14216 | 3976 |
| gridWithScratch | 9032 | 4968 |
| layoutText | 7784 | 5208 |
| layoutBox | 5288 | 2360 |
| contentAlgorithm | 2888 | 984 |
| layoutNode | 2728 | 1160 |

Each level of box nesting therefore touches about three times the stack the original Silk's does. On the
fixtures we simulated (callgrind `--cache-sim=yes`), Silk's full-LTO build executes the same
number of instructions as the original Silk's (within 3%) but has 1.3-2.1x the L1 write misses, concentrated
in these functions, and runs 4-13% slower at steady state (300 layouts, min time).

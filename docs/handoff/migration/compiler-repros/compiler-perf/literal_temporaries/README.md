# Struct literals that take a call result: an extra copy and an unshared slot each

`sretTemps` has four sequential blocks. Each block builds `Pair { .big = make(seed), .tag = n }`,
where `make` (another module, not inlined) returns a 240-byte `Big` through sret, and passes
it by reference. The `Pair` and its temporaries die at the closing brace.

Silk 723 calls `make` into a separate temporary, then copies that temporary into the literal's
slot (one memcpy per block). Neither the sret temporary nor the literal's slot gets
`llvm.lifetime` markers. Each block therefore keeps its own two slots, and the frame is the
sum of all of them. Clang builds the literal in place (no copy) and reuses one slot for all
four blocks.

`byvalTemps` is the control case: a by-value argument (`byValue(b)`) gets the same frame as
clang.

    export PATH=/tmp/vlatest/bin:$PATH    # Silk release 723
    silk --backend=llvm -O2 --root . -o /tmp/lt main.silk
    python3 /home/user/port/perf_tools/frames.py /tmp/lt Temps
    silk --backend=llvm -O2 --root . --dump=llvm -o /tmp/lt main.silk   # sretTemps: 22 allocas, no lifetime.start
    clang -O2 -c -o /tmp/same.o same.c && python3 /home/user/port/perf_tools/frames.py /tmp/same.o
    clang -O2 -c -Xclang -disable-lifetime-markers -o /tmp/same.o same.c && python3 /home/user/port/perf_tools/frames.py /tmp/same.o

Measured (Silk 723, 2026-12-17):

| build | sretTemps frame | sretTemps memcpy calls | byvalTemps frame |
| --- | --- | --- | --- |
| Silk llvm -O2 | 1208 | 4 | 488 |
| Silk direct -O2 | 1216 | n/a | 960 |
| clang -O2 | 248 | 0 | 488 |
| clang -O2, lifetime markers disabled | 1000 | 0 | 1208 |

A local initialized from a literal whose fields are all constants has the same problem, with
a memset instead of a call. The literal is built in a zeroed temporary and then copied whole
into the local.

## Effect on css_layout

The plain-local case from the older `stack_slot_reuse` repro is fixed in 716+ (see that
README). Frames stay large because most of css_layout's big temporaries have this shape:
sret results, literal temporaries and copies. In `layoutText`, 35 of 760 allocas carry
lifetime markers. Frames, llvm -O2 (prologue `sub rsp`), before and after this branch's source
changes, against the original Silk's release build:

| function | Silk 723, before | Silk 723, port/cssperf | Original Silk |
| --- | --- | --- | --- |
| engine.compute | 29304 | 26888 | 13672 |
| layoutBlockPassWith (flat instance) | 20296 | 4408 | 3976 |
| gridWithScratch | 11272 | 11176 | ~5000 |
| layoutText | 8440 | 7928 | 5208 |
| layoutBox | 4120 | 3864 | 2360 |
| contentAlgorithm | 2520 | 2520 | 984 |
| layoutNode | 1896 | 1688 | 1160 |

Splitting `layoutBlockPassWith` into fragmentable and flat instances (PORTING.md §15) cut
its frame from 20.3 KB to 4.4 KB. It made harness compute about 3% faster at llvm -O2.
Across the harness corpus Silk still runs 2.76M Ir of memset against the original Silk's 0.24M, and it has
about 2.3x the original Silk's L1 write misses (cache simulation on a 102-fixture subset: 519K against
223K). Most of both comes from these temporaries.

# Calls across modules are never inlined (llvm backend without LTO, and direct)

Silk compiles each module to its own unit: one LLVM module per Silk module on the llvm backend
(`--dump=llvm` shows each callee of another module as a `declare`), and the link runs no LTO
unless `-flto` is given. Monomorphized generics go into the unit that instantiates them. So
every call from one module to a non-generic function of another module stays a call, however
small the callee. `inline fn` adds only `inlinehint` and `[[gnu::always_inline]]` only
`alwaysinline` to the callee's own unit; neither reaches the caller.

`geom.silk` has small helpers (a NaN-propagating max, a by-reference getter, and three
struct-in/struct-out helpers like css_layout's `Insets`/`Size` methods); `main.silk` calls
them in a loop from another module, and calls copies of them defined in `main.silk`.

    source /home/user/env.sh
    silk --backend=llvm -O2 --root . -o /tmp/cmi main.silk && /tmp/cmi
    silk --backend=llvm -O2 -flto=full --root . -o /tmp/cmi main.silk && /tmp/cmi
    silk --backend=direct -O2 --root . -o /tmp/cmi main.silk && /tmp/cmi

Measured on the 4-core VM, release 687 (ms, two runs):

| loop | llvm -O2 | llvm -O2 -flto=full | direct -O2 |
| --- | --- | --- | --- |
| struct helpers, cross-module | 141, 135 | 90, 70 | 792, 804 |
| struct helpers, same module | 75, 71 | 92, 69 | 528, 522 |
| scalar max, cross-module plain / `inline fn` / `always_inline` | 160-187 / 155-170 / 150-173 | 146-148 | 276-303 |
| scalar max, same module | 146-150 | 144-146 | 260-289 |

So a call into another module costs about 1.9x on llvm -O2 when the helper passes small
structs (the call blocks SROA and constant folding at the caller) and about 10% for a scalar
helper. `-flto=full` removes the difference; the hints do not.

## Effect on css_layout

The layout engine is generic, so its recursive core is instantiated in the harness's
`main` unit, and almost every helper it calls (`BoxNode.styleIndex`, `Insets.horizontal`,
`geometry_base.max`, `BreakKinds.none`, `Layout.zero`, `Input.make`, ...) lives in another
module. On the 823 benchmark fixtures (callgrind, only inside `engine.compute`):

| build | instructions | compute time (benchcorpus.py, sum of medians) |
| --- | --- | --- |
| Original Silk release (`$ORIGINAL_SILK build --release --backend llvm`) | 283 M | 7.05 ms |
| Silk llvm -O2 | 419 M | 11.3-11.7 ms |
| Silk llvm -O2 -flto=thin | | 8.07 ms |
| Silk llvm -O2 -flto=full | 295 M | 7.38 ms |

121 M of the 136 M extra instructions are in functions that full LTO inlines away
(their self cost in the -O2 profile); the 10 most-called are one-line helpers called 0.3 to
1.5 million times each. `silk build --target <exe> --backend=llvm -O2 -flto=full` is
available today (the `std.build` CLI passes `-flto` through); the direct backend ignores it.

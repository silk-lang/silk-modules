# Cross-module inlining limits that remain in release 723

Release 714 imports small functions from other modules. Three limits remain. Each one costs
css_layout calls or copies that original Silk's build does not have.

1. **A large sret result is not inlined, even with `[[gnu::always_inline]]`.**
   `kmod.midZero` returns an 81-field `Mid` (328 bytes) and contains no calls. `main.fill`
   still calls it into a stack temporary and then memcpys the temporary into `*out`. Clang
   inlines the same function and writes the zeroes straight into `*out` with one memset
   (`same.c`).
2. **Only one level is imported.** `kmod.viaOther` is inlined into `callViaOther`, but its
   call to `other.twice` (a third module, two instructions) stays a call. `viaPrivate` (calls a
   private function in its own module) and `leaf` are inlined completely.
3. **Each caller has an import budget.** In the compiler source this is `INLINE_BUDGET` = 320.
   A large caller stops importing once the budget is spent, even for one-instruction
   callees. In css_layout, `emitLine` still makes about 83K calls to `usizeToU32` on the
   harness corpus.

```
export PATH=/tmp/vlatest/bin:$PATH    # Silk release 723
silk --backend=llvm -O2 --root . -o /tmp/cml main.silk
for f in fill callLeaf callViaPrivate callViaOther; do
  objdump -dr --no-show-raw-insn --disassemble=$f /tmp/cml.units/*.o | grep -E 'PLT32|sub .*rsp'
done
clang -O2 -c -o /tmp/same.o same.c && objdump -dr --no-show-raw-insn /tmp/same.o
```

Measured (Silk 723, 2026-12-17):

| function | Silk llvm -O2 | clang -O2 / expected |
| --- | --- | --- |
| fill | call midZero + memcpy, frame 328 | one memset into `*out`, frame 0 |
| callLeaf | inlined | inlined |
| callViaPrivate | inlined | inlined |
| callViaOther | viaOther inlined, call to `other.twice` remains | fully inlined |

## Effect on css_layout

- `Layout.zero()` (geometry_base) and `FragmentInput.continuous()` (fragmentation) have the
  shape in point 1. `FragmentInput.continuous()` and `StoredInput.continuous()` are now built
  from and compared with literal values in place (PORTING.md §15). `Layout.zero()` still goes
  through a temporary at its call sites.
- `StoredInput.pack` (4.4M Ir on the corpus) is not inlined into its callers.
- At the default -O2 the harness corpus runs 296M Ir in Silk against 283.5M in the original Silk (+4.4%).
  `-flto=full` removes these limits: with it, compute measured 5.39 ms against 5.716 ms
  without, before this branch's source changes.

# Cross-module return of a local: two copies, two slots

`kmod.makeKey` copies its input into a local, changes the local, and returns it. It is
`[[gnu::always_inline]]`, and it is inlined into `main.caller`. The inlined body still copies the
input into a temporary, then copies the temporary into the caller's `key`. The returned local
is not built in the caller's slot (no NRVO). The second memmove survives -O2 because the
reference parameters carry no `noalias`/`nocapture`/`readonly` attributes. LLVM therefore
cannot prove that `tweak` and `use` do not see both slots.

`same.c` is the same shape in C.

    export PATH=/tmp/vlatest/bin:$PATH    # Silk release 723
    silk --backend=llvm -O2 --root . -o /tmp/nrvo main.silk
    silk --backend=llvm -O2 --root . --dump=llvm -o /tmp/nrvo main.silk   # makeKey: two memmoves
    objdump -dr --no-show-raw-insn /tmp/nrvo.units/*.o | grep -A30 'caller>:'
    clang -O2 -c -o /tmp/same.o same.c && objdump -dr --no-show-raw-insn /tmp/same.o

Measured on `caller` (Silk 723, 2026-12-17):

| build | 192-byte memcpy calls | frame (bytes) |
| --- | --- | --- |
| Silk llvm -O2 | 2 | 392 |
| clang -O2 | 1 | 192 |

## Effect on css_layout

`cacheKey(shape, input, free)` returns a normalized copy of a 192-byte `Input`. Its 12 call
sites (`var key = cacheKey(...)`) each paid two memcpys and two slots. The port now copies the
input in place (`var key = *input; normalizeKey(shape, &mut key, free);`). See PORTING.md §15,
"Performance deviations". On the harness corpus, memcpy still costs 21.7M Ir in Silk against
10.6M in the original Silk (callgrind, 823 compute fixtures). These sites were the largest group of that
gap that was fixed in source. Together with the `FragmentInput.continuous` and
`ResumeStore.set` changes, the fix made compute about 1.7% faster at llvm -O2.

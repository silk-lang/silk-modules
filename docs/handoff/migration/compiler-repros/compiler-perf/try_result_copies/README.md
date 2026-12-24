# `.Ok(try f())` and `var x = try f()` copy the payload twice

`main.silk` passes a 228-byte payload in a `Result` up three noinline call levels in three
forms: `return .Ok(try f(..));` (how the Silk-to-Silk translation writes the original Silk's
`return run f(..)`), `return f(..);`, and `var x = try f(..); return .Ok(x);`.

    source /home/user/env.sh
    silk --backend=llvm -O2 --root . -o /tmp/trc main.silk && /tmp/trc

Measured (ms, 5 million calls of the outer level, release 687):

| form | llvm -O2 | llvm -O3 | direct -O2 |
| --- | --- | --- | --- |
| `return .Ok(try f(..))` | 137 | 165 | 464 |
| `return f(..)` | 35 | 28 | 348 |
| `var x = try f(..); return .Ok(x)` | 151 | 135 | 427 |

In the LLVM IR of `viaTry1` the callee writes a stack temporary, then the success path
`memmove`s the payload into a second temporary (the `Ok` being built) and that whole
temporary into the `sret` slot: three `memmove`/`memcpy` per level (`pass1`: none; `bound1`:
four). LLVM does not forward them because they are `memmove`s between `align 1` allocas
of the same function with no lifetime markers, and the `sret` pointer is not `noalias`.
The original Silk's backend returns into the caller's slot for the same source.

css_layout's `Result<Layout, LayoutError>` is 240 bytes and is returned through every level
of the recursive layout (`layoutBox`, `contentAlgorithm`, `layoutNode`, ...). In a full-LTO
build of the harness, `memcpy`/`memmove`/`memset` move about twice the bytes the original Silk's build
does inside `compute` (about 110 MB against 55 MB over 5 layouts of the 823 fixtures,
`/home/user/port/perf_tools/memcpy_trace`). css_layout now writes `return f(..);` for
the original Silk's `return run f(..)` (PORTING.md section 15); the `var x = try` form remains.

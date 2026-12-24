# direct_opt_bool_from_compare

The direct backend at `-O1` and above miscompiles a `bool` local that is assigned the result
of a comparison inside a nested `if` and tested after it:

```silk
var opened = false
if (count > 0) {
  var before = &arena.values[count - 1]
  if (before.box == id && before.source == source) {
    target = count - 1
    opened = target == group
  }
}
if (!opened) { ... }
```

`main.silk` is the loop of `emitTextLine` (css_layout/inline_layout.silk) reduced to that
shape. It prints `fragments 1 records 4` and exits 0 with `--backend=direct -O0` and with the
llvm backend at any level; with `--backend=direct -O1`, `-O2` or `-O3` it prints
`fragments 1 records 5` and exits 1: on a later run the block guarded by `!opened` runs
although `target == group` held.

    silk --backend=direct -O1 -o /tmp/x main.silk && /tmp/x; echo $?

Seen as: the css_layout harness built with the direct backend at -O1 or -O2 wrote a
TEXT_LINE_CONTINUED line record before every run of a line, so 52 of the 1,027 layout fixtures
(every one with several runs on a line) differed from the original Silk in `texts`. The -O0 direct build
and every llvm build were identical.

Workaround (inline_layout.silk): `if (target == group) { opened = true; }`.
Related: `direct_opt_enum_ne_select`, also a direct -O1 miscompile of a conditional
assignment that later code tests.

"""CRDT document workloads: the seeded editor of crdt-bench."""
import re

from harness import Case, Program, Skip, patch_text

TITLE = "CRDT documents"
ABOUT = ("The seeded 20,000 character editor from the original Silk's `crdt-bench` against "
         "[crdt_sync/bench.silk](../../crdt_sync/bench.silk). The original Silk copy is patched to print "
         "nanoseconds instead of whole milliseconds. Each workload prints its own time and a checksum.")
NAMES = ("type", "remote", "checkout x50", "textAt x50", "spans x100", "save+load")
LINE = re.compile(r"^(?:crdt_sync )?(.+?) (\d+) (ms|ns)\s+checksum (\d+)$", re.MULTILINE)


def parse(out, err):
    rows = {name: (int(value) / (1e6 if unit == "ns" else 1), checksum)
            for name, value, unit, checksum in LINE.findall(out)}
    if tuple(rows) != NAMES:
        raise Skip(f"unexpected crdt-bench output: {out[:200]!r}")
    return tuple(c for _, c in rows.values()), {name: ms for name, (ms, _) in rows.items()}


def cases(ctx):
    src = ctx.original_copy("lib/crdt/modules/core", "lib/crdt/modules/btree", "lib/crdt/modules/bench")
    main = src / "lib/crdt/modules/bench/src/main.silk"
    if "seconds * 1000 + nanoseconds / 1000000" in main.read_text():
        patch_text(main, "seconds * 1000 + nanoseconds / 1000000", "seconds * 1000000000 + nanoseconds")
        patch_text(main, '"{name} {ms} ms  checksum {checksum}\\n"', '"{name} {ms} ns  checksum {checksum}\\n"')
    programs = {"original": Program([ctx.original_build(main.parents[1], "crdt-bench")])}
    for backend in ctx.backends:
        programs[backend] = Program([ctx.silk_file("crdt_sync/bench.silk", backend)])
    yield Case("editor", programs, parse, rows=[(name, name, "ms") for name in NAMES])

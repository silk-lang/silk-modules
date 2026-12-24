"""Loom views: mounting and diffing declarative lists on the retained tree."""
from suites.silkui import LOOM, SCENARIOS, scenario_cases

TITLE = "Loom views"
ABOUT = ("The `declarative::ViewBenchmark` scenarios of the original Silk's `ui-bench`, which mount and update a "
         "Loom view of list rows on the retained tree, against the same scenarios in "
         "[silkui/bench](../../silkui/bench/) built on Silk's Loom diff planner. One scenario per "
         "process with `--iterations N NAME`; the value is guest time per operation. Both sides "
         "validate the resulting tree internally and the harness checks the scenario name and "
         "operation count. The original Silk runs with `SILK_UI_SERIAL_ENGINE=1`.")
QUICK = ("declarative::ViewBenchmark.mount_list_run_once", "declarative::ViewBenchmark.reverse_rows")


def cases(ctx):
    names = QUICK if ctx.quick else tuple(n for n in SCENARIOS if n.startswith(LOOM))
    yield from scenario_cases(ctx, names)
    yield ("keyed child reconciliation (loom/bench.silk)",
           "Silk's Loom has no standalone keyed-diff benchmark; earlier results compare it against "
           "older Silk revisions only (benchmarks/loom-primary.csv)")
    yield ("DOM templates and ARIA encoding (loom/dom_template_bench.silk, loom/aria_bench.silk)",
           "Silk-only encoder paths with no original Silk counterpart to measure against")

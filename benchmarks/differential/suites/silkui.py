"""Silk UI retained tree, framework and text workloads."""
import re

from harness import ROOT, Case, Program, Skip, run_checked
from suites._ui import original_program, original_tree, try_build

TITLE = "Silk UI tree and text"
ABOUT = ("The FerroUI-style scenarios of the original Silk's `ui-bench` against [silkui/bench](../../silkui/bench/), "
         "run one scenario per process with `--iterations N NAME`, which times only the operation "
         "bodies. The value is guest time per operation. Both sides validate each scenario's result "
         "internally (geometry, counts and tree state) and the harness checks that both ran the named "
         "scenario the same number of times; the two do not print a shared checksum. The original Silk runs with `SILK_UI_SERIAL_ENGINE=1`, as its README asks for backend comparisons, because the Silk port is serial. Text rows run "
         "Silk's `ui-text-bench` against [silkui/text_bench.silk](../../silkui/text_bench.silk) with Inter "
         "and the lib-fonts corpora; they must lay out the same number of messages and glyphs.")

# Operations per process, sized for about 40 ms of the original Silk guest time on the reference host.
SCENARIOS = {
    "stylesheets::Inline.create[Rows=1000]": 3,
    "stylesheets::Inline.idle[Rows=1000]": 2000,
    "stylesheets::Inline.change_class[Rows=1000]": 45,
    "stylesheets::Inline.hover[Rows=1000]": 150,
    "stylesheets::Inline.theme[Rows=1000]": 8,
    "stylesheets::Inline.theme[Rows=5000]": 3,
    "stylesheets::Inline.create[Rows=1000,Cells=3]": 3,
    "stylesheets::Inline.theme[Rows=1000,Cells=3]": 4,
    "stylesheets::Inline.append_row[Rows=1000,Cells=3]": 17,
    "stylesheets::Inline.style_row[Rows=1000,Cells=3]": 116,
    "stylesheets::Inline.theme[Rows=1000,Cells=3,Distinct]": 4,
    "stylesheets::Inline.idle[Rows=5000]": 2000,
    "stylesheets::Tailwind.create[Rows=1000]": 3,
    "stylesheets::Tailwind.idle[Rows=1000]": 2000,
    "stylesheets::Tailwind.change_class[Rows=1000]": 37,
    "stylesheets::Tailwind.hover[Rows=1000]": 91,
    "stylesheets::Tailwind.theme[Rows=1000]": 16,
    "stylesheets::Tailwind.idle[Rows=5000]": 2000,
    "stylesheets::Tailwind.theme[Rows=5000]": 3,
    "stylesheets::RegisteredTailwind.create[Rows=1000]": 3,
    "stylesheets::RegisteredTailwind.idle[Rows=1000]": 2000,
    "stylesheets::RegisteredTailwind.change_class[Rows=1000]": 33,
    "stylesheets::RegisteredTailwind.hover[Rows=1000]": 79,
    "stylesheets::RegisteredTailwind.theme[Rows=1000]": 17,
    "stylesheets::RegisteredTailwind.idle[Rows=5000]": 2000,
    "stylesheets::RegisteredTailwind.theme[Rows=5000]": 3,
    "stylesheets::Inline.idle[Rows=1000,Cells=3]": 2000,
    "stylesheets::Tailwind.create[Rows=1000,Cells=3]": 3,
    "stylesheets::Tailwind.idle[Rows=1000,Cells=3]": 2000,
    "stylesheets::Tailwind.theme[Rows=1000,Cells=3]": 8,
    "stylesheets::Tailwind.append_row[Rows=1000,Cells=3]": 20,
    "stylesheets::Tailwind.style_row[Rows=1000,Cells=3]": 91,
    "stylesheets::Inline.create[Rows=1000,Cells=3,Distinct]": 3,
    "stylesheets::Inline.idle[Rows=1000,Cells=3,Distinct]": 2000,
    "stylesheets::Tailwind.create[Rows=1000,Cells=3,Distinct]": 3,
    "stylesheets::Tailwind.idle[Rows=1000,Cells=3,Distinct]": 2000,
    "stylesheets::Tailwind.theme[Rows=1000,Cells=3,Distinct]": 8,
    "stylesheets::SpaceY.create[Rows=1000,Cells=3]": 3,
    "stylesheets::SpaceY.idle[Rows=1000,Cells=3]": 2000,
    "stylesheets::SpaceY.theme[Rows=1000,Cells=3]": 3,
    "stylesheets::SpaceY.append_row[Rows=1000,Cells=3]": 17,
    "stylesheets::Owl.create[Rows=1000,Cells=3]": 3,
    "stylesheets::Owl.idle[Rows=1000,Cells=3]": 2000,
    "stylesheets::Owl.theme[Rows=1000,Cells=3]": 6,
    "stylesheets::Owl.append_row[Rows=1000,Cells=3]": 5,
    "stylesheets::Zebra.create[Rows=1000,Cells=3]": 3,
    "stylesheets::Zebra.idle[Rows=1000,Cells=3]": 2000,
    "stylesheets::Zebra.theme[Rows=1000,Cells=3]": 4,
    "stylesheets::Zebra.append_row[Rows=1000,Cells=3]": 5,
    "stylesheets::Tailwind.has_class[Rows=1000,Cells=3]": 71,
    "stylesheets::Tailwind.focus_within[Rows=1000,Cells=3]": 39,
    "stylesheets::Tailwind.display_class[Rows=1000,Cells=3]": 21,
    "stylesheets::Tailwind.attribute[Rows=1000,Cells=3]": 110,
    "stylesheets::Tailwind.custom_property[Rows=1000,Cells=3]": 103,
    "trees::Lifetime.build[Tiles=2000]": 3,
    "trees::Lifetime.attach[Tiles=2000]": 2000,
    "trees::Lifetime.attach_top_down[Tiles=2000]": 3,
    "trees::Lifetime.lay_out[Tiles=2000]": 3,
    "trees::Lifetime.detach[Tiles=2000]": 21,
    "trees::Lifetime.clear[Tiles=2000]": 18,
    "trees::Lifetime.first_frame[Tiles=2000]": 3,
    "trees::Propagation.font_family[Tiles=2000]": 3,
    "trees::Propagation.font_weight[Tiles=2000]": 3,
    "trees::Propagation.is_visible[Tiles=2000]": 3,
    "trees::Propagation.flow_direction[Tiles=2000]": 3,
    "trees::Propagation.font_size[Tiles=2000]": 3,
    "trees::Propagation.foreground[Tiles=2000]": 4,
    "trees::Text.create_and_measure[Labels=2000]": 3,
    "trees::Text.change_and_lay_out[Labels=2000]": 3,
    "trees::Text.narrow_and_lay_out[Labels=2000]": 53,
    "trees::Text.ellipsis_long_line[Bytes=360K]": 3,
    "trees::Cards.resize_one_row[Cards=200,Rows=40]": 400,
    "trees::Cards.resize_one_row[Cards=200,Rows=40,contain=strict]": 550,
    "layout_subsystem::PanelMeasureArrange.stack_vertical": 112,
    "layout_subsystem::PanelMeasureArrange.stack_horizontal": 133,
    "layout_subsystem::PanelMeasureArrange.grid": 67,
    "layout_subsystem::PanelMeasureArrange.wrap": 99,
    "layout_subsystem::PanelMeasureArrange.canvas": 3,
    "layout_subsystem::PanelMeasureArrange.uniform_grid": 98,
    "layout_subsystem::Invalidation.resize_one_leaf[Leaves=4000]": 71,
    "layout_subsystem::Invalidation.measure_every_leaf[Leaves=4000]": 5,
    "layout_subsystem::ScrollAnchoring.resize_above[Rows=2000]": 50,
    "layout_subsystem::ScrollAnchoring.scroll_by[Rows=2000]": 2000,
    "layout_subsystem::NestedDepth.remeasure_rearrange[Depth=200]": 139,
    "layout_subsystem::NestedDepth.leaf_resized[Depth=200]": 99,
    "layout_subsystem::SizeChange.wrap": 40,
    "layout_subsystem::SizeChange.stretch_stack": 50,
    "layout_subsystem::SizeChange.star_grid": 48,
    "layout_subsystem::SizeChange.canvas": 103,
    "declarative::ViewBenchmark.mount_list_run_once": 42,
    "declarative::ViewBenchmark.run_unchanged": 192,
    "declarative::ViewBenchmark.run_one_row_changed": 235,
    "declarative::ViewBenchmark.move_one_row": 146,
    "declarative::ViewBenchmark.reverse_rows": 102,
    "declarative::ViewBenchmark.run_parent_of_components[always]": 32,
    "declarative::ViewBenchmark.run_parent_of_components[memoized by default]": 43,
}
QUICK = ("trees::Lifetime.build[Tiles=2000]", "trees::Lifetime.lay_out[Tiles=2000]",
         "trees::Propagation.font_size[Tiles=2000]", "trees::Text.change_and_lay_out[Labels=2000]",
         "layout_subsystem::Invalidation.resize_one_leaf[Leaves=4000]",
         "stylesheets::Inline.theme[Rows=1000]")
# The declarative scenarios measure Loom views on the retained tree; the loom suite runs them.
LOOM = "declarative::"
ORIGINAL_FAILS = ("showcase::",)
ORIGINAL_FAIL_REASON = ("upstream's fixtures/showcase.sheet predates the compiled-sheet format and the "
                    "repository has no generator for it, so the original Silk's ui-bench cannot run it")
# Silk UI runs style and layout on a work pool unless told not to. Silk is serial.
SERIAL = {"SILK_UI_SERIAL_ENGINE": "1"}
LINE = re.compile(r"^(\S.*?) operations (\d+) compute_ns (\d+)$", re.M)
TEXT = re.compile(r"^(mount|labels) messages (\d+) fragments \d+ glyphs (\d+) ms ([0-9.]+) ", re.M)
STREAM = re.compile(r"^stream words (\d+) at (\d+) bytes: us/append (\d+) .*?; at (\d+) bytes: "
                    r"us/append (\d+) ", re.M)


def scenario_parser(name):
    def parse(out, err):
        found = LINE.search(out)
        if not found or found[1] != name:
            raise Skip(f"unexpected ui-bench output for {name}: {(out + err)[-200:]!r}")
        operations = int(found[2])
        return (found[1], operations), {"op_us": int(found[3]) / operations / 1e3}
    return parse


def text_parse(out, err):
    found = TEXT.search(out)
    if not found:
        raise Skip(f"unexpected ui-text-bench output: {(out + err)[-200:]!r}")
    return (found[1], int(found[2]), int(found[3])), {"layout_ms": float(found[4])}


def stream_parse(out, err):
    found = STREAM.search(out)
    if not found:
        raise Skip(f"unexpected ui-text-bench stream output: {(out + err)[-200:]!r}")
    return (int(found[1]), int(found[2]), int(found[4])), {"short_us": float(found[3]),
                                                          "long_us": float(found[5])}


def ui_bench(ctx):
    """Silk's ui-bench, after compiling its stylesheet fixtures again: the checked-in
    rows/registered/siblings .sheet files predate the compiled format dev.119 reads, which made
    every stylesheet scenario stop with "a benchmark failed to run"."""
    modules = original_tree(ctx) / "silk-ui/modules"
    stamp = modules / "bench/fixtures/.recompiled"
    if not stamp.exists():
        run_checked(["node", "bench/scripts/compile-stylesheet.mjs"], cwd=modules,
                    what="compile the ui-bench stylesheet fixtures")
        stamp.write_text("")
    return original_program(ctx, "silk-ui/modules/bench", "ui-bench")


def scenario_cases(ctx, names):
    """Cases for ui-bench scenarios, or a skip tuple when the original Silk's ui-bench does not build."""
    cwd = ROOT / "silkui/bench"
    original, gap = try_build(lambda: ui_bench(ctx), "ui-bench")
    if gap:
        yield gap
        return
    silk = ctx.each_backend(lambda b: ctx.silk_target("silkui/bench", "ui-bench", b))
    for name in names:
        count = str(SCENARIOS[name])
        programs = {"original": Program([original, "--iterations", count, name], cwd=cwd, env=SERIAL)}
        programs.update({b: Program([exe, "--iterations", count, name], cwd=cwd)
                         for b, exe in silk.items()})
        yield Case(name, programs, scenario_parser(name), primary="op_us", unit="µs")


def cases(ctx):
    names = QUICK if ctx.quick else tuple(n for n in SCENARIOS if not n.startswith(LOOM))
    yield from scenario_cases(ctx, names)
    yield ("showcase::animate", ORIGINAL_FAIL_REASON)

    text, gap = try_build(lambda: original_program(ctx, "silk-ui/modules/text/tools/bench", "ui-text-bench"),
                          "ui-text-bench")
    if gap:
        yield gap
        return
    corpora = ctx.modules / "lib/fonts/modules/shape/bench/corpora"
    font = ctx.work.parent / "font-downloads/Inter-Regular.ttf"
    if not font.exists():
        local = ROOT / "fonts/fixtures/Inter-Regular.ttf"
        font = local if local.exists() else None
    if font is None or not (corpora / "latin-prose.txt").exists():
        yield ("ui-text-bench", "needs Inter-Regular.ttf (run the fonts suite first, which downloads "
                                "it to build/differential/font-downloads) and the lib-fonts corpora")
        return
    silk = ctx.each_backend(lambda b: ctx.silk_file("silkui/text_bench.silk", b))
    messages = "300" if ctx.quick else "1000"
    runs = [
        ("text: mount", ["mount", "Inter", corpora / "latin-prose.txt", messages, font], text_parse),
        ("text: mount, shaping caches off",
         ["fresh-mount", "Inter", corpora / "latin-prose.txt", messages, font], text_parse),
        ("text: labels", ["labels", "Inter", corpora / "ui-labels.txt", "5000", font], text_parse),
    ]
    for name, args, parse in runs:
        programs = {"original": Program([text, *args])}
        programs.update({b: Program([exe, *args]) for b, exe in silk.items()})
        yield Case(name, programs, parse, primary="layout_ms",
                   note="Silk splits text into fewer fragments than the original Silk, so the fragment checksums "
                        "differ; messages and glyph counts must match.")
    args = ["stream", "Inter", corpora / "latin-prose.txt", "2000", font]
    programs = {"original": Program([text, *args])}
    programs.update({b: Program([exe, *args]) for b, exe in silk.items()})
    yield Case("text: stream", programs, stream_parse,
               rows=[("short paragraph", "short_us", "µs"), ("long paragraph", "long_us", "µs")],
               note="Microseconds per appended word near the start and the end of a paragraph "
                    "growing to 2,000 words. Only the word count and paragraph sizes are compared.")

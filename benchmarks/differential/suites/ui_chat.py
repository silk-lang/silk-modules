"""First layout of the 1,000 message chat scene on the retained UI tree."""
import re

from harness import ROOT, Case, Program, Skip
from suites._ui import original_program

TITLE = "UI chat scene"
ABOUT = ("Style resolution and first layout of xbench's chat-1000 scene (30,625 nodes, 13,045 text "
         "nodes, four font faces) from the original Silk's `ui-bench-chat` against [ui_bench_chat](../../ui_bench_chat/). "
         "Every process builds the tree and lays it out several times and prints the median of its own "
         "timers. All three must print the same output checksum, node counts and glyph counts per face. "
         "Silk adopts a precompiled sheet and Silk compiles the CSS source before the timed phases.")
CHECK = re.compile(r"^(ui_nodes \d+ text_nodes \d+)|(glyphs by face: .*)|(checksum 0x[0-9a-f]+)$", re.M)
MEDIAN = re.compile(r"^median of \d+: style_ms ([0-9.]+)\s+layout_ms ([0-9.]+)\s+style\+layout_ms ([0-9.]+)"
                    r"(?:\s+paint_ms ([0-9.]+))?", re.M)


def parse(out, err):
    found = MEDIAN.search(out)
    glyphs = re.search(r" glyphs (\d+) ", out)
    tokens = [m.group(0) for m in CHECK.finditer(out)]
    if not found or not glyphs or len(tokens) != 3:
        raise Skip(f"unexpected ui-bench-chat output: {out[-300:]!r}")
    metrics = {"style": float(found[1]), "layout": float(found[2]), "style+layout": float(found[3])}
    if found[4]:
        metrics["paint"] = float(found[4])
    return (*tokens, glyphs[1]), metrics


def cases(ctx):
    cwd = ROOT / "ui_bench_chat"
    runs = "3" if ctx.quick else "5"
    original = original_program(ctx, "silk-ui/modules/bench/chat", "ui-bench-chat")
    programs = {"original": original}
    for backend in ctx.backends:
        programs[backend] = ctx.silk_target("ui_bench_chat", None, backend, out_name="ui-bench-chat")

    def group(flags):
        return {label: Program([exe, "--fonts", "fonts", "--runs", runs, *flags], cwd=cwd)
                for label, exe in programs.items()}

    yield Case("first layout", group(["--no-timing"]), parse,
               rows=[("style", "style", "ms"), ("layout", "layout", "ms"),
                     ("style and layout", "style+layout", "ms")])
    yield Case("first layout, shaping caches off", group(["--no-timing", "--fresh"]), parse,
               rows=[("style and layout", "style+layout", "ms")])
    yield Case("first layout and paint", group(["--no-timing", "--paint"]), parse,
               rows=[("paint", "paint", "ms")],
               note="Paint is the CPU painter on both sides. Painted pixels are not compared, only the "
                    "layout checksum.")

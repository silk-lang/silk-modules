"""Fonts: shaping corpora and table parsing."""
import re
import shutil
import subprocess

from harness import ROOT, Case, Program, Skip

TITLE = "Fonts"
ABOUT = ("Shaping runs the original Silk's `font-shape-bench` against the Silk port in [fonts/tools](../../fonts/tools/) "
         "over the corpora in `modules/lib/fonts/modules/shape/bench/corpora`, by line and by word. "
         "Parsing runs `font-parse-bench` against [fonts/parse_bench](../../fonts/parse_bench/). "
         "Times are the programs' own `compute_ns`, per pass over the corpus or per parse iteration. "
         "Call counts, glyph counts and checksums must match. The full font matrix comes from the pinned "
         "downloads of the original Silk's `fetch-fonts.sh`; without network access the subset fonts in "
         "`fonts/fixtures` are used instead.")
STATS = re.compile(r"calls (\d+) glyphs (\d+) ns/call \d+\.\d ns/glyph \d+\.\d checksum (\d+)\n")
TIMER = re.compile(r"compute_ns (\d+)\n")
FIXTURES = ROOT / "fonts/fixtures"
LATIN = ("Inter-Regular.ttf", "Roboto-Regular.ttf", "NotoSans-Regular.ttf", "JetBrainsMono-Regular.ttf")
CJK = "NotoSansCJKsc-Regular.otf"
PARSE_MODES = ("cmap", "glyf", "hmtx", "cff", "cffsub")


def fetched_fonts(ctx):
    """The pinned upstream fonts, or None when they cannot be downloaded."""
    target = ROOT / "build/differential/font-downloads"
    script = ctx.modules / "lib/fonts/modules/shape/bench/fetch-fonts.sh"
    if ctx.quick or not script.exists():
        return None
    try:
        job = subprocess.run(["sh", str(script), str(target)], capture_output=True, timeout=600)
    except subprocess.TimeoutExpired:
        return None
    return target if job.returncode == 0 else None


def shape_matrix(fonts):
    if fonts is None:
        sans = FIXTURES / "NotoSans-Regular.subset.ttf"
        return [("latin-prose", FIXTURES / "NotoSerif-Regular.subset.ttf"), ("ui-labels", sans),
                ("arabic", FIXTURES / "Amiri-Regular.subset.ttf"),
                ("cjk", FIXTURES / "MPLUS1p-Regular.subset.ttf"), ("mixed", sans),
                ("aat-latin", sans), ("code", sans), ("devanagari", sans), ("emoji", sans),
                ("scripts", sans)]
    # The 15 corpus and font pairs of modules/shape/bench/run.sh.
    return [(name, fonts / f) for name in ("latin-prose", "ui-labels") for f in LATIN] + [
        ("code", fonts / LATIN[3]), ("cjk", fonts / CJK),
        ("arabic", fonts / "NotoNaskhArabic-Regular.ttf"),
        ("devanagari", fonts / "NotoSansDevanagari-Regular.ttf"),
        ("emoji", fonts / "NotoColorEmoji.ttf"), ("mixed", fonts / LATIN[2]), ("mixed", fonts / CJK)]


def shape_parser(iterations):
    def parse(out, err):
        info, timer = STATS.fullmatch(out), TIMER.fullmatch(err)
        if not info or not timer:
            raise Skip(f"unexpected font-shape-bench output {out[:160]!r} {err[:160]!r}")
        return info.groups(), {"pass_ms": int(timer[1]) / iterations / 1e6}
    return parse


def parse_parser(iterations):
    def parse(out, err):
        timer = TIMER.fullmatch(err)
        if not re.fullmatch(r"[0-9]+\n", out) or not timer:
            raise Skip(f"unexpected font-parse-bench output {out[:160]!r} {err[:160]!r}")
        return out.strip(), {"iteration_ms": int(timer[1]) / iterations / 1e6}
    return parse


def original_tools(ctx):
    src = ctx.original_copy("lib/fonts/modules/types", "lib/fonts/modules/parse", "lib/fonts/modules/shape")
    base = src / "lib/fonts/modules"
    return (ctx.original_build(base / "shape/bench", "font-shape-bench"),
            ctx.original_build(base / "parse/bench", "font-parse-bench"))


def name_of(font):
    return font.name.replace(".subset", "").rsplit(".", 1)[0]


def cases(ctx):
    original_shape, original_parse = original_tools(ctx)
    shape = {"original": original_shape}
    parse = {"original": original_parse}
    for backend in ctx.backends:
        shape[backend] = ctx.silk_target("fonts/tools", "font-shape-bench", backend)
        parse[backend] = ctx.silk_target("fonts/parse_bench", "font-parse-bench", backend)
    fonts = fetched_fonts(ctx)
    corpora = ctx.modules / "lib/fonts/modules/shape/bench/corpora"
    iterations = 3 if ctx.quick else 20
    for corpus, font in shape_matrix(fonts):
        for mode in ("lines", "words"):
            args = [mode, font, corpora / f"{corpus}.txt", iterations, "--single-sample"]
            yield Case(f"shape {corpus}, {name_of(font)}, {mode}",
                       {key: Program([exe, *args], cwd=ROOT) for key, exe in shape.items()},
                       shape_parser(iterations), primary="pass_ms", unit="ms")

    if fonts is None:
        inputs = [(FIXTURES / "NotoSans-Regular.subset.ttf", ("cmap", "glyf", "hmtx"), 200),
                  (FIXTURES / "Cantarell.subset.otf", ("cff", "cffsub"), 200)]
    else:
        inputs = [(fonts / "NotoSans-Regular.ttf", ("cmap", "glyf", "hmtx"), 20),
                  (fonts / CJK, ("cmap", "hmtx", "cff", "cffsub"), 3)]
    for font, modes, count in inputs:
        count = max(1, count // 3) if ctx.quick else count
        for mode in modes:
            yield Case(f"parse {mode}, {name_of(font)}",
                       {key: Program([exe, mode, font, count]) for key, exe in parse.items()},
                       parse_parser(count), primary="iteration_ms", unit="ms")
    yield ("WOFF decode (webfonts/bench.silk)", "Silk's font-web package has no benchmark program")

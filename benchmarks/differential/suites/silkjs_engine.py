"""JavaScript engine workloads on the original Silk and Silk SilkJS engines."""
import importlib.util
import json
import math
from pathlib import Path
import re
import subprocess

from harness import ROOT, Case, Program, Skip, run_checked

TITLE = "SilkJS engine"
ABOUT = (
    "The same JavaScript files on the original Silk's release `silkjs-engine` CLI (built as one codegen unit with "
    "`silk task release`, the build its README says to measure) and on the Silk `silkjs` CLI from "
    "[silkjs_runtime](../../silkjs_runtime/), run with `--max-steps` raised so the step budget never "
    "ends a run. Macro programs are checked against the C QuickJS outputs in `macro/expected.json`. "
    "The eight V8 benchmarks run a fixed number of iterations and validate themselves; process CPU "
    "is reported. QuickJS `microbench.js` reports its own best ns per operation (copied with "
    "`max_iterations` lowered from 100 to 10 so a run fits the time budget); every engine must run "
    "the same list of tests. The geomean row is the geometric mean over those tests. The object rows "
    "are the descriptor workloads of [object_bench.py](../../silkjs/object_bench.py).")

ENGINE = "silkjs/modules/engine"
STEPS = "--max-steps=1000000000000"
V8_ORDER = ["richards", "deltablue", "crypto", "raytrace", "earley-boyer", "regexp", "splay",
            "navier-stokes"]
V8_RUNNER = """var __print = (typeof print === 'function') ? print : console.log.bind(console);
for (var s = 0; s < BenchmarkSuite.suites.length; s++) {
  var suite = BenchmarkSuite.suites[s];
  for (var i = 0; i < suite.benchmarks.length; i++) {
    var b = suite.benchmarks[i];
    BenchmarkSuite.ResetRNG(); b.Setup();
    for (var k = 0; k < %d; k++) b.run();
    b.TearDown();
  }
  __print(suite.name + ' done');
}
"""
MICRO_LINE = re.compile(r"^\s*(\w+)\s+(\d+)\s+([0-9.]+)\s*$")


def original_engine(ctx):
    """The one-unit release CLI; falls back to `silk build --release`."""
    src = ctx.original_copy(ENGINE, "silkjs/modules/benchkit")
    package = src / ENGINE
    marker = ctx.work / "original-one-unit.done"
    if not marker.exists():
        try:
            run_checked([ctx.original, "task", "release"], cwd=package, what="silk task release",
                        timeout=5400)
            marker.write_text("1\n")
        except Skip:
            pass
    return ctx.original_build(package, "silkjs-engine")


def silk_cli(ctx, backend):
    return ctx.silk_target("silkjs_runtime", "silkjs", backend)


def stdout_check(out, err):
    return out, {}


def probe(program, seconds=600):
    """Return None if the program runs to completion, else the reason it did not."""
    try:
        job = subprocess.run([str(a) for a in program.argv], cwd=program.cwd, capture_output=True,
                             text=True, timeout=seconds)
    except subprocess.TimeoutExpired:
        return f"did not finish within {seconds} s"
    if job.returncode:
        lines = (job.stderr or job.stdout).strip().splitlines() or [f"exit {job.returncode}"]
        return f"Silk engine fails: {lines[-1][:240]}"
    return None


def micro_parse(out, err):
    rows = {}
    for line in out.splitlines():
        found = MICRO_LINE.match(line)
        if found and found[1] != "total":
            rows[found[1]] = float(found[3])
    if len(rows) < 10:
        raise Skip(f"unexpected microbench output: {out[:300]!r}")
    metrics = {"ns_" + name: value for name, value in rows.items()}
    positive = [v for v in rows.values() if v > 0]
    metrics["geomean_ns"] = math.exp(sum(math.log(v) for v in positive) / len(positive))
    return tuple(rows), metrics


def load_object_cases():
    spec = importlib.util.spec_from_file_location("object_bench", ROOT / "silkjs/object_bench.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.CASES


def cases(ctx):
    original = original_engine(ctx)
    clis = {backend: silk_cli(ctx, backend) for backend in ctx.backends}
    bench = ctx.modules / ENGINE / "bench"
    scripts = ctx.work / "scripts"
    scripts.mkdir(exist_ok=True)

    def programs(script):
        result = {"original": Program([original, script], cwd=scripts)}
        for backend, exe in clis.items():
            result[backend] = Program([exe, STEPS, script], cwd=scripts)
        return result

    def checked(name, script, **options):
        progs = programs(script)
        reason = probe(progs[ctx.backends[0]])
        if reason:
            return (name, reason)
        return Case(name, progs, **options)

    # Macro programs, checked against the C QuickJS oracle.
    expected = json.loads((bench / "macro/expected.json").read_text())
    for script in sorted((bench / "macro").glob("*.js")):
        if script.stem not in expected:
            continue
        yield checked(f"macro {script.stem}", script, parse=stdout_check,
                      expect=expected[script.stem])

    # V8 suite at fixed iterations, as scripts/v8bench.py --instructions runs it.
    spec = importlib.util.spec_from_file_location("v8bench", ctx.modules / ENGINE / "scripts/v8bench.py")
    v8 = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(v8)
    base = (bench / "v8/base.js").read_text()
    for name in V8_ORDER:
        iterations = max(1, v8.FIXED[name] // (2 if ctx.quick else 1))
        script = scripts / f"v8-{name}.js"
        script.write_text(base + (bench / f"v8/{name}.js").read_text() + V8_RUNNER % iterations)
        yield checked(f"V8 {name} x{iterations}", script, parse=stdout_check,
                      note="" if iterations == v8.FIXED[name] else "quick mode halves the iterations")

    # Object descriptor workloads from silkjs/object_bench.py.
    for name, (want, source) in load_object_cases().items():
        script = scripts / f"object-{name}.js"
        script.write_text(source)
        yield checked(f"object {name}", script, parse=stdout_check, expect=want.decode() + "\n")

    yield ("lexer and parser corpus",
           "silkjs/bench.silk times Silk's internal Lexer and Parser API, which has no original Silk driver; "
           "parse cost through the CLI is covered by macro parse and macro startup")

    # QuickJS microbench with a shorter calibration loop.
    text = (bench / "microbench.js").read_text()
    if text.count("var max_iterations = 100;") != 1:
        yield ("microbench", "microbench.js no longer sets max_iterations = 100")
        return
    micro = scripts / "microbench.js"
    micro.write_text(text.replace("var max_iterations = 100;", "var max_iterations = 10;"))
    progs = programs(micro)
    if ctx.quick:
        for prog in progs.values():
            prog.argv += ["prop_", "array_read", "string_build", "sort_bench"]
    job = subprocess.run([str(a) for a in progs["original"].argv], cwd=scripts, capture_output=True,
                         text=True, timeout=1800)
    if job.returncode:
        yield ("microbench", f"Silk run failed: {job.stderr.strip()[-200:]}")
        return
    _, metrics = micro_parse(job.stdout, job.stderr)
    tests = [k[3:] for k in metrics if k.startswith("ns_")]
    rows = [("geomean of %d tests" % len(tests), "geomean_ns", "ns")]
    rows += [(name, "ns_" + name, "ns") for name in tests]
    yield Case("microbench", progs, micro_parse, rows=rows, rounds=3, timeout=1800,
               note="three rounds: each value is already the best of many timed loops")

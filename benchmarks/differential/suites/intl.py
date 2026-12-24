"""ECMA-402 Intl workloads on the original Silk and Silk SilkJS engines."""
from pathlib import Path

from harness import Case, Skip
from suites.silkjs_engine import STEPS, probe, original_engine, silk_cli

TITLE = "SilkJS Intl"
ABOUT = (
    "ECMA-402 workloads from [intl_js](suites/intl_js/) on the original Silk's release `silkjs-engine` CLI (with `--experimental`, which installs Intl) and on "
    "the Silk `silkjs` CLI. Each script times its own loop with `Date.now()` after a short warmup and "
    "prints a checksum of every formatted string, which must match across engines. `empty loop` is a "
    "plain counting loop, the generic VM baseline against which the Intl rows can be read.")

HERE = Path(__file__).resolve().parent / "intl_js"


def parse(out, err):
    check, ms = None, None
    for line in out.splitlines():
        if line.startswith("check "):
            check = line[6:].strip()
        elif line.startswith("ms "):
            ms = float(line[3:])
    if check is None or ms is None:
        raise Skip(f"unexpected output: {(out or err)[-300:]!r}")
    return check, {"loop_ms": ms}


def cases(ctx):
    original = original_engine(ctx)
    clis = {backend: silk_cli(ctx, backend) for backend in ctx.backends}
    scripts = ctx.work / "scripts"
    scripts.mkdir(exist_ok=True)
    common = (HERE / "_common.js").read_text()
    for source in sorted(HERE.glob("*.js")):
        if source.name.startswith("_"):
            continue
        script = scripts / source.name
        script.write_text(common + source.read_text())
        progs = {"original": _program(original, "--experimental", script, scripts)}
        for backend, exe in clis.items():
            progs[backend] = _program(exe, STEPS, script, scripts)
        name = source.stem.replace("_", " ")
        reason = probe(progs[ctx.backends[0]])
        if reason:
            yield (name, reason)
            continue
        yield Case(name, progs, parse, primary="loop_ms")


def _program(exe, steps, script, cwd):
    from harness import Program
    argv = [exe] + ([steps] if steps else []) + [script]
    return Program(argv, cwd=cwd)

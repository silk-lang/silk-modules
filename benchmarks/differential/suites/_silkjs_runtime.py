"""Shared setup for the suites that run JavaScript on the two Node-compatible runtimes:
The original Silk's `silkjs` executable (modules/silkjs/modules/runtime) against Silk's `silkjs-native`
(silkjs_runtime). Imported by silkjs_runtime.py, compression.py and sqlite.py."""
import json
import os
from pathlib import Path
import shutil
import subprocess

from harness import Case, Program, ROOT, Skip, optimize_flags, run_checked

HERE = Path(__file__).resolve().parent
WORKLOADS = HERE / "runtime_js" / "workloads.cjs"
# Silk's VM stops a script after a default instruction budget, which the original Silk and Node do not have.
# Lift it so long workloads finish; the gap itself is listed in the suite notes.
SILK_FLAGS = ("--max-steps", "1000000000000")
ENV = {"SILKJS_PREPARSE_THREADS": "0", "NODE_OPTIONS": "", "BUN_OPTIONS": ""}


def shared_dir(ctx):
    path = ctx.work.parent / "silkjs_runtime"
    path.mkdir(parents=True, exist_ok=True)
    return path


def original_runtime(ctx):
    """The release original Silk runtime. Building it takes 10 to 15 minutes and about 8 GB, and needs
    Clang 22 or newer and the runtime's native dependencies, so it is found rather than built:
    $SILKJS_ORIGINAL, or build/differential/silkjs_runtime/silkjs."""
    candidates = [os.environ.get("SILKJS_ORIGINAL"), shared_dir(ctx) / "silkjs"]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return Path(candidate).resolve()
    raise Skip("no original Silk runtime: build it with `python3 tools/build.py --release --output "
               "<silk-modules>/build/differential/silkjs_runtime/silkjs` in "
               "modules/silkjs/modules/runtime (Clang 22+ via SILK_CLANG), or set SILKJS_ORIGINAL")


def silk_runtime(ctx, backend):
    """silk build --target silkjs-native, copied aside per backend."""
    out = shared_dir(ctx) / backend / "silkjs-native"
    if out.exists():
        return out
    package = ROOT / "silkjs_runtime"
    missing = [p for p in ("build/native/libsilkjs_amaro.a", "build/native/libsilkjs_wamr.a",
                           "build/native/libsilkjs_openssl.a", "build/libnghttp2.a")
               if not (ROOT / p).exists()]
    if missing:
        raise Skip(f"silkjs-native needs {', '.join(missing)}: run `python3 silkjs_native/prepare.py "
                   "-j 2 openssl wamr amaro` and `sh silkjs_http2/prepare.sh` from the checkout root")
    built = package / ".silk-cache/out/silkjs-native"
    built.unlink(missing_ok=True)       # a failed link must not leave the other backend's file
    job = subprocess.run([ctx.silk, "build", "--target", "silkjs-native", f"--backend={backend}", *optimize_flags(backend)],
                         cwd=package, capture_output=True, text=True)
    if job.returncode or not built.exists():
        first = next((l for l in (job.stdout + job.stderr).splitlines() if l.strip()), "no output")
        raise Skip(f"silk build --target silkjs-native --backend={backend} failed: {first[:200]}")
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(built, out)
    return out


def runtimes(ctx):
    """({label: executable}, [skip tuples]) for the original and every Silk backend that builds."""
    found = {"original": original_runtime(ctx)}
    skipped = []
    for backend in ctx.backends:
        try:
            found[backend] = silk_runtime(ctx, backend)
        except Skip as reason:
            skipped.append((f"Silk {backend} runtime", str(reason)))
    if len(found) < 2:
        raise Skip("; ".join(reason for _, reason in skipped))
    return found, skipped


def program(label, exe, *args, cwd=None):
    flags = SILK_FLAGS if label != "original" else ()
    return Program([exe, *flags, *args], cwd=cwd, env=ENV)


def parse_workload(out, err):
    lines = [l for l in out.splitlines() if l.startswith("{")]
    if not lines:
        raise Skip(f"no result line: {(out + err)[-300:]!r}")
    row = json.loads(lines[-1])
    return row["check"], {"script_ms": row["ns"] / 1e6}


def workload_cases(ctx, names, title=None):
    """One Case per JavaScript workload in runtime_js/workloads.cjs."""
    found, skipped = runtimes(ctx)
    yield from skipped
    scratch = ctx.work / "scratch"
    scratch.mkdir(parents=True, exist_ok=True)
    for name in names:
        programs = {label: program(label, exe, WORKLOADS, name, scratch) for label, exe in found.items()}
        yield Case(name, programs, parse_workload, primary="script_ms", timeout=300)

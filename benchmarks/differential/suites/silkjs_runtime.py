"""The Node-compatible runtime: cold start and script workloads on the original Silk's silkjs and Silk's silkjs-native."""
from pathlib import Path

from harness import Case
from suites._silkjs_runtime import program, runtimes, workload_cases

TITLE = "SilkJS runtime"
ABOUT = ("Silk's release `silkjs` runtime (modules/silkjs/modules/runtime) against Silk's "
         "`silkjs-native` (silkjs_runtime), both with one preparse thread. Cold start cases are "
         "the upstream `bench/coldstart` scripts, timed as whole processes. Script workloads in "
         "[runtime_js/workloads.cjs](suites/runtime_js/workloads.cjs) time their own loop after a "
         "warmup and print a checksum that every runtime must match. Silk runs with `--max-steps` "
         "raised: its default VM instruction budget stops long scripts, which the original Silk does not do. "
         "Compression and node:sqlite workloads have their own sections.")
COLD = ("empty.js", "hello.js", "cjs.cjs", "esm.mjs", "fsread.cjs", "local.cjs", "net.cjs", "timer.js")
SCRIPTS = ("sha256-4m", "hmac-small", "aes-gcm", "base64", "hex", "utf8-decode", "text-encoder",
           "json-roundtrip", "blob-read", "blob-stream", "structured-clone", "url-parse",
           "set-immediate", "promise-chain", "timers-zero", "event-emitter", "spawn-sync",
           "fs-write-read", "fs-stream-read", "fs-stat-many")


def parse_cold(out, err):
    return out, {}


def cases(ctx):
    found, skipped = runtimes(ctx)
    yield from skipped
    cold = ctx.original_copy("silkjs/modules/runtime/bench/coldstart") / "silkjs/modules/runtime/bench/coldstart/cases"
    for name in COLD:
        programs = {label: program(label, exe, name, cwd=cold) for label, exe in found.items()}
        yield Case(f"cold start {Path(name).stem}", programs, parse_cold, primary="wall_ms",
                   rounds=None if not ctx.quick else 5)
    for case in workload_cases(ctx, SCRIPTS):
        if not isinstance(case, tuple):
            yield case

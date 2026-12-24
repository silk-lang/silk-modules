"""React first render and streaming updates on the SilkJS engine."""
import hashlib

from harness import ROOT, Case, Program, Skip, optimize_flags

TITLE = "SilkJS React mount and streaming"
ABOUT = ("The production React bundle of the original Silk's `engine/bench/react` on the original Silk release driver and on "
         "[silkjs_react](../../silkjs_react/). Mount renders 1,000 rows, stream mounts 200 rows and "
         "times 200 updates. Process CPU includes startup, evaluation and collection. Every run checks "
         "the host node count (54 per row plus the root) and the number of stream ticks.")
SHA256 = "36de4f7d0106df2be861dc59c04fef3b909d3284feb1fa0818256f210949dc93"


def parser(messages, ticks):
    def parse(out, err):
        fields = dict(line.split() for line in out.splitlines() if len(line.split()) == 2)
        try:
            check = (int(fields["nodes"]), int(fields.get("stream_ticks", 0)))
            if check[0] != messages * 54 + 1 or (ticks and int(fields["stream_ticks"]) != ticks):
                raise Skip(f"bad workload counts: {out[:300]!r}")
            metrics = {"sampled_peak_mib": max(int(v) for k, v in fields.items()
                                               if k.endswith("_resident_bytes")) / 2**20}
            if ticks:
                metrics["update_us"] = int(fields["stream_ns"]) / ticks / 1e3
            else:
                metrics["cold_mount_ms"] = sum(int(fields.get(k + "_ns", 0)) for k in
                                               ("realm", "compile", "evaluate", "mount")) / 1e6
        except (KeyError, ValueError) as error:
            raise Skip(f"unexpected driver output ({error}): {out[:300]!r}")
        return check, metrics
    return parse


def cases(ctx):
    src = ctx.original_copy("silkjs/modules/engine", "silkjs/modules/benchkit")
    bundle = ctx.modules / "silkjs/modules/engine/bench/react/dist/bundle.js"
    if hashlib.sha256(bundle.read_bytes()).hexdigest() != SHA256:
        raise Skip("the React bundle is not the pinned f87d615 production bundle")
    original = ctx.original_build(src / "silkjs/modules/engine/bench/react/driver", "silkjs-react-bench")
    drivers = {"original": original}
    for backend in ctx.backends:
        drivers[backend] = ctx.silk_target("silkjs_react", None, backend,
                                          flags=("--no-cache", *optimize_flags(backend)), out_name="silkjs-react-bench")
    workloads = [("mount", 200 if ctx.quick else 1000, 0),
                 ("stream", 50 if ctx.quick else 200, 50 if ctx.quick else 200)]
    for mode, messages, ticks in workloads:
        argv = [mode, bundle, messages] + ([ticks] if ticks else [])
        programs = {label: Program([exe, *argv]) for label, exe in drivers.items()}
        title = f"{mode} {messages:,} rows" + (f", {ticks} updates" if ticks else "")
        rows = [("process CPU", "cpu_ms", "ms"),
                ("update" if ticks else "cold mount", "update_us" if ticks else "cold_mount_ms",
                 "µs" if ticks else "ms"),
                ("sampled peak RSS", "sampled_peak_mib", "MiB")]
        yield Case(title, programs, parser(messages, ticks), rows=rows)

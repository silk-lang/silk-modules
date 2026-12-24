"""The embedded JavaScript engine, natively and as WebAssembly guests."""
import os
from pathlib import Path
import re
import shutil

from harness import ROOT, Case, Program, Skip, optimize_flags, run_checked

TITLE = "SilkJS embedded and WASI"
ABOUT = (
    "Silk's `silkjs-wasi-bench` (engine/bench/wasi) against the Silk port "
    "[silkjs_wasi_bench](../../silkjs_wasi_bench/). Each run creates one engine, evaluates the "
    "unmodified `fib.js` or `closures.js` macro and prints its checksum; `compute` is the time the "
    "program reports for compiling and running the script (Silk's interval also includes VM setup, "
    "see the port's README). The native rows use release builds. The WebAssembly rows run every "
    "guest under the same Node `node:wasi` host through [silkjs_wasm/run.mjs](../../silkjs_wasm/run.mjs): "
    "Silk's `wasm32-wasip1` LLVM build, Silk Direct as a freestanding module with the runner's libc "
    "imports, and Silk LLVM objects linked by Zig with wasi-libc. Process CPU there includes Node "
    "startup and Wasm compilation.")

PACKAGE = "silkjs/modules/engine"
WORKLOADS = {"fib": "75025", "closures": "27300000"}
COMPUTE = re.compile(r"^compute_ns (\d+)$", re.MULTILINE)


def parser(name):
    def parse(out, err):
        found = COMPUTE.search(err)
        if out.strip() != f"{name} checksum {WORKLOADS[name]}" or not found:
            raise Skip(f"unexpected output {out[:120]!r} {err[-200:]!r}")
        return out.strip(), {"compute_ms": int(found[1]) / 1e6}
    return parse


def node_exe():
    for candidate in (os.environ.get("NODE"), "/opt/node24/bin/node", shutil.which("node")):
        if candidate and Path(candidate).exists():
            return candidate
    raise Skip("Node is not installed")


def zig_exe(ctx):
    for candidate in (os.environ.get("ZIG"), shutil.which("zig"),
                      str(ctx.work.parent / "tools/zig/zig")):
        if candidate and Path(candidate).exists():
            return candidate
    return None


def silk_guest(ctx, kind):
    out = ctx.work / "silk" / f"silkjs-wasi-bench-{kind}"
    if kind in ("direct", "wasi"):
        out = out.with_suffix(".wasm")
    if out.exists():
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    source = "silkjs_wasi_bench/main.silk"
    common = [ctx.silk, "--root", "silkjs"]
    if kind == "direct":
        run_checked(common + ["--backend=direct", "--target", "wasm32-unknown-unknown",
                              "--cfg", "wasmHostImports", "-O3", "-o", out, source], cwd=ROOT,
                    what="silk wasm direct")
    elif kind == "wasi":
        zig = zig_exe(ctx)
        if not zig:
            raise Skip("Zig is needed to link the Silk WASI guest (set ZIG or put zig on PATH)")
        objects = ctx.work / "silk/wasi-objects"
        shutil.rmtree(objects, ignore_errors=True)
        objects.mkdir(parents=True)
        run_checked(common + ["--backend=llvm", "--no-cache", "--target", "wasm32-unknown-unknown", "-O3", "-c",
                              "-o", objects / "main.o", source], cwd=ROOT, what="silk wasm llvm")
        units = sorted((objects / "main.o.units").glob("*.o"))
        run_checked([zig, "cc", "-target", "wasm32-wasi", "-O3", "-Wl,-z,stack-size=8388608",
                     "-Wl,--strip-all", "silkjs_wasm/host.c", *units, "-o", out], cwd=ROOT,
                    what="zig cc wasm32-wasi")
    else:
        backend = kind.removeprefix("native-")
        run_checked(common + [f"--backend={backend}", *optimize_flags(backend), "-o", out, source], cwd=ROOT,
                    what=f"silk native {backend}")
    return out


def original_guest(ctx, src, wasm):
    package = src / PACKAGE / "bench"
    if not wasm:
        return ctx.original_build(package, "silkjs-wasi-bench")
    found = list(package.glob("build/wasm32-wasip1/release/silkjs-wasi-bench.wasm"))
    if not found:
        run_checked([ctx.original, "build", "--release", "--ignore-silk-version", "--target", "wasm32-wasip1", "--backend", "llvm"],
                    cwd=package, what="silk build wasm32-wasip1", timeout=5400)
        found = list(package.glob("build/wasm32-wasip1/release/silkjs-wasi-bench.wasm"))
    if not found:
        raise Skip("silk build produced no silkjs-wasi-bench.wasm")
    return found[0]


def first_error(reason):
    lines = str(reason).splitlines()
    errors = [l for l in lines if "error" in l]
    return (errors[0] if errors else lines[0])[:300]


def cases(ctx):
    src = ctx.original_copy(PACKAGE, "silkjs/modules/benchkit")
    rows = [("compute", "compute_ms", "ms"), ("process CPU", "cpu_ms", "ms")]

    original = original_guest(ctx, src, wasm=False)
    native = {"original": original}
    for backend in ctx.backends:
        native[backend] = silk_guest(ctx, "native-" + backend)
    for name in WORKLOADS:
        programs = {label: Program([exe, name]) for label, exe in native.items()}
        yield Case(f"native {name}", programs, parser(name), rows=rows)

    node = node_exe()
    runner = ROOT / "silkjs_wasm/run.mjs"
    try:
        guests = {"original": original_guest(ctx, src, wasm=True)}
    except Skip as reason:
        for name in WORKLOADS:
            yield (f"WebAssembly {name}", f"Silk wasm32-wasip1 build failed: {first_error(reason)}")
        return
    kinds = {"direct": "direct", "llvm": "wasi"}
    for backend in ctx.backends:
        try:
            guests[backend] = silk_guest(ctx, kinds[backend])
        except Skip as reason:
            for name in WORKLOADS:
                yield (f"WebAssembly {name} (Silk {backend})", first_error(reason))
    if len(guests) < 2:
        return
    for name in WORKLOADS:
        programs = {label: Program([node, "--no-warnings", runner, wasm, name])
                    for label, wasm in guests.items()}
        yield Case(f"WebAssembly {name}", programs, parser(name), rows=rows,
                   note="Silk Direct is a freestanding module, the other two are WASI Preview 1 commands")

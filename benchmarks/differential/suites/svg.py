"""SVG: parse, style, lay out and rasterize whole documents."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import urllib.request

from harness import ROOT, Case, Program, Skip, run_checked

TITLE = "SVG"
ABOUT = ("Silk's `svg-render-test-harness` against the Silk port in "
         "[svg/render_harness](../../svg/render_harness/), both rendering the same file to a PNG with the "
         "fonts in `fonts/fixtures`. The documents are the deterministic workloads of "
         "`modules/lib/svg/modules/bench/workloads.json`, written by "
         "[svg_workloads.silk](suites/svg_workloads.silk) from the Silk port of the generator, plus the "
         "pinned Ghostscript Tiger when it can be downloaded. Time is the renderer's process CPU from "
         "`wait4`, so it includes startup, file I/O and PNG encoding. The two rasterizers do not "
         "produce identical edge pixels. A workload counts as equivalent when both images have the same "
         "size, the mean absolute channel difference is at most 1.0 of 255 and at most 2% of pixels differ "
         "by more than 32 in any channel. Each later run must reproduce the PNG that passed that check. "
         "Peak RSS has a floor of about 10 MiB from the measuring helper.")
WORKLOADS = ("instances", "largemap", "mixedcurves", "paintservers", "stylesheets",
             "compositing", "clipping", "masking", "filters")
TIGER_SHA256 = "5211e169283f43ab8ad7ea7998d917d5fbb3c568ac85c1a0217e86792822684d"
MEAN_LIMIT = 1.0
OUTLIER_LIMIT = 0.02
HELPER = Path(__file__).with_name("_svg_render.py")


def original_cli(ctx):
    src = ctx.original_copy("lib/svg", "lib/graphics", "lib/fonts", "lib/css")
    return ctx.original_build(src / "lib/svg/svg-render-test-harness", "svg-render-test-harness")


def workloads(ctx):
    directory = ctx.work / "workloads"
    if not (directory / "filters.svg").exists():
        directory.mkdir(parents=True, exist_ok=True)
        generator = ctx.silk_file("benchmarks/differential/suites/svg_workloads.silk", "direct", flags=("-O1",))
        run_checked([generator, directory], what="svg workload generator")
    manifest = json.loads((ctx.modules / "lib/svg/modules/bench/workloads.json").read_text())
    return directory, manifest["workloads"]


def tiger(directory):
    target = directory / "tiger.svg"
    if not target.exists():
        url = "https://upload.wikimedia.org/wikipedia/commons/f/fd/Ghostscript_Tiger.svg"
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "svg-benchmark"})
            data = urllib.request.urlopen(request, timeout=60).read()
        except OSError as error:
            return None, f"the pinned asset could not be downloaded ({error})"
        if hashlib.sha256(data).hexdigest() != TIGER_SHA256:
            return None, "the downloaded asset does not match the pinned SHA-256"
        target.write_bytes(data)
    return target, None


def difference(left, right):
    """None when the images are equivalent, else a short description."""
    import numpy
    from PIL import Image
    a = numpy.asarray(Image.open(left).convert("RGBA")).astype(int)
    b = numpy.asarray(Image.open(right).convert("RGBA")).astype(int)
    if a.shape != b.shape:
        return f"sizes differ: {a.shape[1]} × {a.shape[0]} against {b.shape[1]} × {b.shape[0]}"
    delta = abs(a - b)
    mean = float(delta.mean())
    outliers = float((delta.max(axis=2) > 32).mean())
    if mean > MEAN_LIMIT or outliers > OUTLIER_LIMIT:
        return (f"mean channel difference {mean:.2f} of 255, "
                f"{outliers * 100:.1f}% of pixels differ by more than 32")
    return None


def parse(out, err):
    state = re.search(r"^output (.+)$", out, re.MULTILINE)
    cpu = re.search(r"^cpu_ns (\d+)$", out, re.MULTILINE)
    if not state or not cpu:
        raise Skip(f"unexpected helper output {out[:200]!r} {err[-300:]!r}")
    return state[1], {"render_cpu_ms": int(cpu[1]) / 1e6}


def cases(ctx):
    try:
        import numpy  # noqa: F401
        from PIL import Image  # noqa: F401
    except ImportError:
        raise Skip("the pixel comparison needs the Python packages numpy and Pillow")
    exes = {"original": original_cli(ctx)}
    for backend in ctx.backends:
        exes[backend] = ctx.silk_file("svg/render_harness/main.silk", backend)
    directory, manifest = workloads(ctx)
    out = ctx.work / "png"
    out.mkdir(exist_ok=True)
    inputs = [(name, directory / f"{name}.svg", []) for name in WORKLOADS]
    asset, reason = tiger(directory)
    if asset:
        box = manifest["tiger"]["viewport_normalization"]
        inputs.append(("tiger", asset, ["--width", box["width"], "--height", box["height"]]))
    else:
        yield ("tiger 900 × 900", reason)
    for name, source, extra in inputs:
        programs, digests, problem = {}, {}, None
        for label, exe in exes.items():
            png = out / f"{name}-{label}.png"
            args = [exe, source, "-o", png, "--font-dir", ROOT / "fonts/fixtures", *extra]
            job = subprocess.run([str(a) for a in args], capture_output=True, timeout=600)
            if job.returncode or not png.exists():
                problem = f"{label} renderer exited {job.returncode}"
                break
            digests[label] = hashlib.sha256(png.read_bytes()).hexdigest()
            if label != "original":
                problem = difference(out / f"{name}-silk.png", png)
                if problem:
                    problem = f"Silk {label} output is not equivalent to the original Silk: {problem}"
                    break
            programs[label] = Program(["python3", HELPER, digests[label], *args])
        size = manifest.get(name, {}).get("config", {}).get("size", 900)
        title = f"{name} {size} × {size}"
        if problem:
            yield (title, problem)
            continue
        yield Case(title, programs, parse, expect="ok", primary="render_cpu_ms", unit="ms")
    yield ("iconset, 128 icons at 32 × 32 (svg/bench.silk)",
           "Silk measures this through the svg_bench protocol (parse, render, end-to-end with an "
           "in-process timer), which Silk has no program for; one icon per process would only time startup")
    yield ("image workloads (svg/bench_images.silk)",
           "needs the svg_bench protocol on the Silk side and cjpeg for the JPEG inputs")

"""2D vector rasterization: six scenes with byte-exact output."""
import re

from harness import ROOT, Case, Program, Skip

TITLE = "Graphics vector rasterizer"
ABOUT = ("Silk's `graphics-vector-bench` against [graphics/vector/bench](../../graphics/vector/bench/). "
         "Each program renders six 512 × 512 scenes 20 times and prints its own median frame time. "
         "All six RGBA images must hash to the digests in `graphics/vector/bench/silk.sha256` on every run.")
SCENES = ("fills", "strokes", "gradients", "polygon", "icons", "images")
DIGEST = re.compile(r"^([0-9a-f]{64})\s+(vector-\S+\.rgba)$", re.MULTILINE)


def expected():
    rows = (line.split() for line in (ROOT / "graphics/vector/bench/silk.sha256").read_text().splitlines())
    return tuple(sorted((name, digest) for digest, name in rows))


def parse(out, err):
    times = {}
    for line in (out + err).splitlines():
        bits = line.split()
        if len(bits) == 2 and bits[0] in SCENES:
            times[bits[0]] = float(bits[1])
    if set(times) != set(SCENES):
        raise Skip(f"missing scene timings: {err[-300:]!r}")
    return tuple(sorted((name, digest) for digest, name in DIGEST.findall(out))), times


def program(ctx, label, exe):
    # Each program writes its images into the working directory, so every
    # one gets its own and the digests are printed after it exits.
    cwd = ctx.work / "out" / label
    cwd.mkdir(parents=True, exist_ok=True)
    return Program(["sh", "-c", '"$0" && sha256sum vector-*.rgba', exe], cwd=cwd)


def cases(ctx):
    src = ctx.original_copy("lib/graphics/modules/vector")
    original = ctx.original_build(src / "lib/graphics/modules/vector/bench", "graphics-vector-bench")
    programs = {"original": program(ctx, "original", original)}
    for backend in ctx.backends:
        exe = ctx.silk_target("graphics/vector/bench", None, backend, out_name="graphics_vector_bench")
        programs[backend] = program(ctx, backend, exe)
    yield Case("scene", programs, parse, expect=expected(),
               rows=[(scene, scene, "ms") for scene in SCENES],
               note="Median of 20 frames inside each process.")
    yield ("whole-image filters (graphics-vector-filter-bench)",
           "Silk has no port of the original Silk's filter-bench program; filters are only measured against older Silk revisions")
    yield ("UI renderer on WebGPU (graphics-ui-renderer-bench)",
           "Silk has no matching benchmark program; graphics/ui_renderer has software Vulkan numbers without an original Silk pair")
    yield ("atlas packing, blur and dilation (graphics/bench.silk)",
           "Silk has no program with these workloads")

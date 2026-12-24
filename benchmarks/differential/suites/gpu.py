"""WebGPU wrapper overhead on software Vulkan."""
import json
import os
from pathlib import Path

from harness import ROOT, Case, Program, Skip

TITLE = "WebGPU on software Vulkan"
ABOUT = ("Silk's `gpu-webgpu-bench` against [gpu/bench](../../gpu/bench/), both on the pinned Dawn release "
         "and the same Mesa Lavapipe driver with two rasterizer threads. The time is each program's own "
         "clock around encoding, queue writes and submission per frame; queue drain and readback are "
         "outside it. Workload, counts, the readback checksum and the `checked` flag must match. "
         "These numbers describe the wrapper on a software adapter, not GPU throughput. "
         "Prerequisites: `sh gpu/prepare.sh`, and a Lavapipe ICD from `sh gpu/bench/lavapipe.sh` "
         "(Debian 13) or the `mesa-vulkan-drivers` package. Set `VK_DRIVER_FILES` to use another adapter.")
WORKLOADS = ("draws", "writes", "binds", "rects10k", "rects100k")
DAWN = ("https://github.com/google/dawn/releases/download/v20261027.184652/"
        "Dawn-106704a9ac3fc21b1580ea85aea302ac17d416f1-ubuntu-latest-Release.tar.gz")


def driver():
    chosen = os.environ.get("VK_DRIVER_FILES")
    if chosen:
        return chosen
    for path in (ROOT / "build/gpu/lavapipe/lvp.json", Path("/usr/share/vulkan/icd.d/lvp_icd.json")):
        if path.exists():
            return str(path)
    raise Skip("no Lavapipe ICD found; run sh gpu/bench/lavapipe.sh, install mesa-vulkan-drivers, "
               "or set VK_DRIVER_FILES")


def original_bench(ctx):
    src = ctx.original_copy("lib/native")
    archive = ROOT / "build/gpu/dawn.tar.gz"
    saved = os.environ.get("SILK_ARCHIVE_MIRROR")
    if saved is None and archive.exists():
        # Reuse the archive gpu/prepare.sh already verified instead of downloading it again.
        os.environ["SILK_ARCHIVE_MIRROR"] = f"{DAWN}=file://{archive}"
    try:
        return ctx.original_build(src / "lib/native/modules/gpu/webgpu/bench", "gpu-webgpu-bench")
    finally:
        if saved is None:
            os.environ.pop("SILK_ARCHIVE_MIRROR", None)


def parser(workload, count, frames):
    def parse(out, err):
        try:
            row = json.loads(out)
        except ValueError:
            raise Skip(f"unexpected benchmark output {out[:200]!r} {err[-300:]!r}")
        if row.get("schema") != 1 or row["cpu_ns"] <= 0:
            raise Skip(f"bad benchmark record {row!r}")
        check = (row["workload"], row["n"], row["frames"], row["checksum"], row["checked"])
        return check, {"frame_us": row["cpu_ns"] / frames / 1e3}
    return parse


def cases(ctx):
    if not (ROOT / "build/gpu/libsilk_dawn.so").exists():
        raise Skip("build/gpu/libsilk_dawn.so is missing; run sh gpu/prepare.sh from the repository root")
    icd = driver()
    exes = {"original": original_bench(ctx)}
    for backend in ctx.backends:
        exes[backend] = ctx.silk_target("gpu/bench", None, backend, out_name="webgpu_bench")
    frames = 5 if ctx.quick else 10
    count = 10000
    for index, workload in enumerate(WORKLOADS):
        actual = {"rects10k": 10000, "rects100k": 100000}.get(workload, count)
        env = {"BENCH_CASE": index, "BENCH_FRAMES": frames, "BENCH_N": count,
               "VK_DRIVER_FILES": icd, "LP_NUM_THREADS": 2}
        checksum = 16712008635831575701 if workload == "writes" else 15506621279517942565
        yield Case(workload, {key: Program([exe], cwd=ROOT / "gpu/bench", env=env)
                               for key, exe in exes.items()},
                   parser(workload, actual, frames), primary="frame_us", unit="µs",
                   expect=(workload, actual, frames, checksum, True))
    yield ("recording thread CPU (gpu/bench/thread_compare.sh)",
           "a second view of the same workloads; not wired into this suite")

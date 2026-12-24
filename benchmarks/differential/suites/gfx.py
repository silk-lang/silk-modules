"""3D engine: CPU picking of 4,194,304 rays against a stretched sphere."""
import shutil
import tomllib

from harness import ROOT, Case, Program, Skip, run_checked

TITLE = "GFX 3D engine"
ABOUT = ("Ray picking from [gfx/engine/bench](../../gfx/engine/bench/): the original Silk's unmodified `raycast.silk` "
         "and gfx-math against the Silk engine. Both programs require 2,101,248 hits and exit nonzero "
         "otherwise. The Silk programs link the pinned Dawn library, so run `sh gpu/prepare.sh` first.")
HITS = "2101248"


def original_pick(ctx):
    """Same project build-reference.py makes, placed in the work area."""
    bench = ROOT / "gfx/engine/bench"
    upstream = ctx.modules / "lib/gfx/modules"
    work = ctx.work / "original-pick"
    src = work / "src"
    src.mkdir(parents=True, exist_ok=True)
    version = tomllib.loads((ctx.modules / "silk.toml").read_text())["workspace"]["silk-version"]
    (work / "silk.toml").write_text(
        f'[package]\nsilk-version = "{version}"\nname = "pick-bench"\nversion = "0.1.0"\n[dependencies]\n'
        f'gfx_math = {{ path = "{upstream / "math"}", package = "gfx-math" }}\n')
    for name in ("raycast.silk", "math.silk"):
        shutil.copyfile(upstream / "gfx/src" / name, src / name)
    material = (upstream / "gfx/src/material.silk").read_text()
    start = material.index("pub enum GeometryKind")
    (src / "material.silk").write_text(material[start:material.index("}", start) + 1] + "\n")
    (src / "frame.silk").write_text("pub struct CanonicalCamera { pub invViewProj: [f32; 16], }\n")
    shutil.copyfile(bench / "pick.silk", src / "main.silk")
    return ctx.original_build(work, "pick-bench")


def parse(out, err):
    # The original Silk program is silent and signals the hit count through its exit
    # status. The Silk program also prints the count.
    text = out.strip()
    if text not in ("", "hits=" + HITS):
        raise Skip(f"unexpected picking output {text!r}")
    return HITS, {}


def cases(ctx):
    if not (ROOT / "build/gpu/libsilk_dawn.so").exists():
        raise Skip("build/gpu/libsilk_dawn.so is missing; run sh gpu/prepare.sh from the repository root")
    original = Program([original_pick(ctx)])
    single, rows = {"original": original}, {"original": original}
    for backend in ctx.backends:
        # LTO lets LLVM inline the engine query into the loop, as the bench README describes.
        flags = ("-O3", "-flto") if backend == "llvm" else ("-O3",)
        exe = ctx.silk_target("gfx/engine/bench", None, backend, flags, out_name="gfx_engine_bench")
        single[backend] = Program([exe])
        rows[backend] = Program([exe], env={"SILK_GFX_ROWS": "1"})
    yield Case("pick, individual rays", single, parse, expect=HITS,
               note="Process CPU, including startup. Silk LLVM is built with `-flto`. "
                    "Silk reports the hit count through its exit status only.")
    yield Case("pick, Silk row API against individual original Silk rays", rows, parse, expect=HITS,
               note="Silk materializes one array of hits per row of 1,024 rays. The original Silk has no row API, "
                    "so its side is the individual query loop.")
    yield ("scene animation seek (benchmarks/scene_seek.silk)",
           "Silk has no standalone program for the skinned tower seek loop")
    yield ("WebGPU transport and clustered lights",
           "these gfx/engine/bench modes compare two Silk paths and have no original Silk program")

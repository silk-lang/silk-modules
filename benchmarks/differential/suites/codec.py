"""Image codecs: JPEG decode through the jpeg_bench protocol."""
import glob
import json
from pathlib import Path
import shutil

from harness import Case, Program, Skip, run_checked

TITLE = "Image codecs"
ABOUT = ("Silk's `jpeg_bench.silk` against [codec/jpeg_bench.silk](../../codec/jpeg_bench.silk), both speaking "
         "`decode FILE ITERATIONS WARMUP`. Time is the decoder's own clock per decode, without input I/O "
         "or hashing. The FNV-1a checksum of the RGBA output and the image size must match. Silk reuses "
         "caller storage while the original Silk allocates inside each decode, so the figures include that API "
         "difference. The original Silk decoder is built with its LLVM backend, as in [JPEG.md](../../codec/JPEG.md). "
         "The 512 × 384 fixtures are generated with Pillow from the formulas in that file.")


def fixtures(ctx, directory):
    """The four generated images of codec/JPEG.md, plus one repository photo."""
    photo = ctx.modules / "silk-ui/modules/assets/assets/photos/photo-01.jpg"
    if photo.exists():
        shutil.copyfile(photo, directory / "photo-160x120.jpg")
        yield "photo 160 × 120, baseline YCbCr", "photo-160x120.jpg", None
    try:
        from PIL import Image
    except ImportError:
        for name in ("gray baseline", "gray progressive", "RGB 4:2:0 baseline", "RGB 4:2:0 progressive"):
            yield f"{name} 512 × 384", None, "Pillow is not installed, so the fixture cannot be generated"
        return
    for mode, label in (("L", "gray"), ("RGB", "RGB 4:2:0")):
        coefficients = [(3, 5), (7, 11), (13, 17)][:len(mode)]
        raw = bytes((x * a + y * b) % 256 for y in range(384) for x in range(512)
                    for a, b in coefficients)
        image = Image.frombytes(mode, (512, 384), raw)
        for scan in ("baseline", "progressive"):
            name = f"{mode}-{scan}.jpg"
            if not (directory / name).exists():
                image.save(directory / name, quality=90, subsampling=2 if mode == "RGB" else 0,
                           progressive=scan == "progressive")
            yield f"{label} {scan} 512 × 384", name, None


def parser(iterations, warmup):
    def parse(out, err):
        try:
            row = json.loads(out)
        except ValueError:
            raise Skip(f"jpeg_bench printed {out[:200]!r} {err[:200]!r}")
        if (row.get("protocol") != 1 or row["iterations"] != iterations or row["warmup"] != warmup
                or row["elapsed_ns"] <= 0):
            raise Skip(f"bad jpeg_bench protocol record {row!r}")
        check = (str(row["checksum"]), row["width"], row["height"])
        return check, {"decode_ms": row["elapsed_ns"] / iterations / 1e6}
    return parse


def original_decoder(ctx):
    out = ctx.work / "original-jpeg-bench"
    if out.exists():
        return out
    compilers = sorted(glob.glob(str(Path(ctx.original).resolve().parent.parent / "toolchains/*/bin/silkc")))
    silkc = shutil.which("silkc") or (compilers[-1] if compilers else None)
    if not silkc:
        raise Skip("silkc was not found on PATH or under the original Silk toolchains directory")
    src = ctx.original_copy("lib/graphics/modules/codec/src")
    run_checked([silkc, "build", "src/jpeg_bench.silk", "--optimization", "speed", "--backend", "llvm",
                 "-o", out], cwd=src / "lib/graphics/modules/codec", what="silkc build jpeg_bench")
    return out


def cases(ctx):
    data = ctx.work / "fixtures"
    data.mkdir(parents=True, exist_ok=True)
    iterations, warmup = (3, 1) if ctx.quick else (10, 2)
    exes = {"original": original_decoder(ctx)}
    for backend in ctx.backends:
        exes[backend] = ctx.silk_file("codec/jpeg_bench.silk", backend)
    for label, name, reason in fixtures(ctx, data):
        if reason:
            yield (f"JPEG decode, {label}", reason)
            continue
        # The original Silk program resolves FILE against its working directory.
        programs = {key: Program([exe, "decode", name, iterations, warmup], cwd=data)
                    for key, exe in exes.items()}
        yield Case(f"JPEG decode, {label}", programs, parser(iterations, warmup),
                   primary="decode_ms", unit="ms")
    yield ("PNG encode and decode (benchmarks/codec_cpu.silk)",
           "Silk has no PNG benchmark program; the Silk driver only compares Silk revisions")

"""The xbench cpu scenes: silk-direct against vel-direct."""
import base64
from pathlib import Path
import re
import shutil
import subprocess
import sys

from harness import ROOT, Case, Program, Skip, run_checked
from suites._ui import silk_tree, try_build

TITLE = "Silk UI xbench scenes"
ABOUT = ("The windowless scenes of Silk's `silk-ui/xbench` (feed, wall, stream, churn; SCENES.md "
         "there), run by `silk-direct` and by its Vel port [vel-direct](../../silkui/xbench/). Both "
         "build every node themselves from the same corpus and stylesheet and run frames back to "
         "back on a fake 1/120 s clock. A small driver stamps the apps' `XB` lines; the value is "
         "wall milliseconds per frame of each driver. Node counts and frame counts must match. "
         "vel-direct differs from silk-direct in ways its README lists (it cascades styles in the "
         "app, rasterizes glyphs at scale 1 and runs on one thread). The Silk build needs Dawn: "
         "set SILK_ARCHIVE_MIRROR if Silk cannot download it.")

SCENES = {
    "feed": ("scroll", "sweep"),
    "wall": ("update", "pan"),
    "stream": ("stream",),
    "churn": ("grow-1", "grow-2", "grow-3"),
}
QUICK = ("wall",)
DRIVE = Path(__file__).resolve().parent / "_xbench_drive.py"
# silk.toml for silk-direct inside the shared Silk UI tree. The upstream template pins the
# libraries by Git revision for the split repositories; the monorepo has them by path.
TOML = """[package]
name = "silk-direct"
version = "0.1.0"

[dependencies]
ui_tree = { path = "../../../modules/tree", package = "ui-tree" }
ui_tree_window = { path = "../../../modules/tree/window", package = "ui-tree-window" }
ui_inspect_server = { path = "../../../modules/inspect/server", package = "ui-inspect-server" }
font_collection = { path = "../../../../lib/fonts/modules/collection", package = "font-collection" }
atlas = { path = "../../../../lib/graphics/modules/atlas", package = "graphics-atlas" }
vector = { path = "../../../../lib/graphics/modules/vector", package = "graphics-vector" }
window = { path = "../../../../lib/native/modules/platform/window", package = "platform-window" }
webgpu = { path = "../../../../lib/native/modules/gpu/webgpu", package = "gpu-webgpu" }
"""
# The stylesheet as @silkui/vite compiles it for the React build, fonts inlined as data URLs.
SHEET = """
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const [compiler, css, out] = process.argv.slice(2);
const { compileStylesheet } = await import(compiler);
const resolveUrl = url => /^[a-z][a-z0-9+.-]*:/i.test(url) ? url :
  'data:application/octet-stream;base64,' + readFileSync(resolve(dirname(css), url)).toString('base64');
const { bytes } = compileStylesheet(readFileSync(css, 'utf8'), { resolveUrl });
writeFileSync(out, bytes);
"""


def silk_direct(ctx):
    tree = silk_tree(ctx)
    xbench = tree / "silk-ui/xbench"
    app = xbench / "apps/silk-direct"
    built = list(app.glob("build/*/release/silk-direct"))
    if built:
        return built[0]
    (app / "silk.toml").write_text(TOML)
    assets = app / "assets"
    assets.mkdir(exist_ok=True)
    shutil.copy2(xbench / "content/corpus.txt", assets / "corpus.txt")
    for i in range(4):
        data = base64.b64encode((xbench / f"assets/images/picture-{i}.png").read_bytes()).decode()
        (assets / f"picture-{i}.dataurl").write_text("data:image/png;base64," + data)
    script = ctx.work / "compile-sheet.mjs"
    script.parent.mkdir(parents=True, exist_ok=True)
    script.write_text(SHEET)
    compiler = tree / "silk-ui/modules/js/packages/vite/src/compiler.js"
    run_checked(["node", script, compiler.as_uri(), xbench / "style/bench.css", assets / "app.sheet"],
                what="compile bench.css for silk-direct")
    return ctx.silk_build(app, "silk-direct", args=("--release", "--ignore-warnings"))


def vel_direct(ctx, backend, xbench):
    """vel-direct and its assets in one directory per backend (the app reads ./assets)."""
    out = ctx.work / backend / "vel-direct-app"
    exe = out / "vel-direct"
    if exe.exists():
        return exe
    program = ctx.vel_target("silkui/xbench", "vel-direct", backend)
    sheet = ctx.vel_target("silkui/xbench", "vel-direct-sheet", backend)
    (out / "assets").mkdir(parents=True, exist_ok=True)
    run_checked([sheet, xbench, out / "assets/app.vcs"], what="vel-direct-sheet")
    shutil.copy2(xbench / "content/corpus.txt", out / "assets/corpus.txt")
    for i in range(4):
        shutil.copy2(xbench / f"assets/images/picture-{i}.png", out / f"assets/picture-{i}.png")
    shutil.copy2(program, exe)
    return exe


def parser(drivers):
    def parse(out, err):
        nodes = re.search(r"^nodes (\d+)$", out, re.M)
        paint = re.search(r"^first-paint ([0-9.]+)$", out, re.M)
        found = {m[1]: (int(m[2]), float(m[3])) for m in re.finditer(r"^driver (\S+) (\d+) ([0-9.]+)$", out, re.M)}
        if not nodes or not paint or any(d not in found for d in drivers):
            raise Skip(f"incomplete xbench output: {(out + err)[-300:]!r}")
        check = (int(nodes[1]), tuple(found[d][0] for d in drivers))
        metrics = {"first_paint_ms": float(paint[1])}
        metrics.update({f"{d}_ms": found[d][1] for d in drivers})
        return check, metrics
    return parse


def cases(ctx):
    xbench = ctx.modules / "silk-ui/xbench"
    if not (xbench / "content/corpus.txt").exists():
        yield ("xbench scenes", f"{xbench} is missing")
        return
    if shutil.which("node") is None:
        yield ("xbench scenes", "needs node to compile the stylesheet for silk-direct")
        return
    silk, gap = try_build(lambda: silk_direct(ctx), "silk-direct")
    if gap:
        yield gap
        return
    vel = ctx.each_backend(lambda b: vel_direct(ctx, b, xbench))
    for scene in (QUICK if ctx.quick else SCENES):
        drivers = SCENES[scene]
        programs = {"silk": Program([sys.executable, DRIVE, silk, scene])}
        programs.update({b: Program([sys.executable, DRIVE, exe, scene]) for b, exe in vel.items()})
        rows = [("first paint", "first_paint_ms", "ms")] + [(d, f"{d}_ms", "ms/frame") for d in drivers]
        yield Case(f"xbench {scene}", programs, parser(drivers), rows=rows, primary=f"{drivers[0]}_ms",
                   timeout=900)

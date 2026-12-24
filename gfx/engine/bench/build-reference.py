"""Build the unmodified upstream raycasting source and math, without WebGPU."""
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tomllib

root = Path(__file__).resolve().parent
modules = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root.parents[3] / "modules"
upstream = modules / "lib/gfx/modules"
version = tomllib.loads((modules / "silk.toml").read_text())["workspace"]["silk-version"]
work = root / ".silk-cache/original"
src = work / "src"
src.mkdir(parents=True, exist_ok=True)
(work / "silk.toml").write_text(
    f'[package]\nsilk-version = "{version}"\nname = "pick-bench"\nversion = "0.1.0"\n[dependencies]\n'
    f'gfx_math = {{ path = "{upstream / "math"}", package = "gfx-math" }}\n'
)
for name in ("raycast.silk", "math.silk"):
    shutil.copyfile(upstream / "gfx/src" / name, src / name)
# Only these declarations are referenced by raycast.silk.
material = (upstream / "gfx/src/material.silk").read_text()
start = material.index("pub enum GeometryKind")
(src / "material.silk").write_text(material[start:material.index("}", start)+1]+"\n")
(src / "frame.silk").write_text("pub struct CanonicalCamera { pub invViewProj: [f32; 16], }\n")
shutil.copyfile(root / "pick.silk", src / "main.silk")
compiler = shlex.split(os.environ.get("ORIGINAL_SILK", os.path.expanduser("~/.silk-original/bin/silk")))
subprocess.run(compiler + ["build", "--release"], cwd=work, check=True)

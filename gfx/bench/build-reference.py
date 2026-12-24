"""Build the original Silk reference workloads against an unmodified modules checkout."""
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tomllib

root = Path(__file__).resolve().parent
modules = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root.parents[2] / "modules"
gfx = modules / "lib/gfx/modules"
version = tomllib.loads((modules / "silk.toml").read_text())["workspace"]["silk-version"]
work = root / ".silk-cache/original"
src = work / "src"
if src.exists():
    shutil.rmtree(src)
src.mkdir(parents=True)
deps = {
    "gfx_math": ("math", "gfx-math"),
    "gfx_gpu": ("gpu", "gfx-gpu"),
    "gfx_render": ("render", "gfx-render"),
    "gfx_scene": ("scene", "gfx-scene"),
    "gfx_shader_graph": ("shader_graph", "gfx-shader-graph"),
    "gfx_motion": ("motion", "gfx-motion"),
}
lines = [f'[package]\nsilk-version = "{version}"\nname = "gfx-bench"\nversion = "0.1.0"\n[dependencies]']
for name, (path, package) in deps.items():
    lines.append(f'{name} = {{ path = "{gfx / path}", package = "{package}" }}')
lines.append(f'ui_assets = {{ path = "{modules / "silk-ui/modules/assets"}", package = "ui-assets" }}')
(work / "silk.toml").write_text("\n".join(lines) + "\n")
for file in (root / "reference").glob("*.silk"):
    shutil.copyfile(file, src / file.name)
compiler = shlex.split(os.environ.get("ORIGINAL_SILK", os.path.expanduser("~/.silk-original/bin/silk")))
subprocess.run(compiler + ["build", "--release"], cwd=work, check=True)

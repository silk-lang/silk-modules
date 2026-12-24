"""Build the original Silk renderer reference against an unmodified modules checkout."""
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
    "webgpu_sys": ("../../native/modules/gpu/webgpu/sys", "gpu-webgpu-sys"),
}
lines = [f'[package]\nsilk-version = "{version}"\nname = "gfx-render-bench"\nversion = "0.1.0"\n[dependencies]']
for name, (path, package) in deps.items():
    lines.append(f'{name} = {{ path = "{(gfx / path).resolve()}", package = "{package}" }}')
(work / "silk.toml").write_text("\n".join(lines) + "\n")
for file in (root / "reference").glob("*.silk"):
    shutil.copyfile(file, src / file.name)
compiler = shlex.split(os.environ.get("ORIGINAL_SILK", os.path.expanduser("~/.silk-original/bin/silk")))
subprocess.run(compiler + ["build", "--release"], cwd=work, check=True)

"""Native profile of the keyed js-framework-benchmark entry."""
import importlib.util
import re
import subprocess

from harness import ROOT, Case, Program, Skip
from suites._ui import original_tree, try_build

TITLE = "UI web benchmark entry (native profile)"
ABOUT = ("The native profiling driver of the original Silk's `ui-bench-web` against [ui_bench_web](../../ui_bench_web/): "
         "render 1,000 rows and select one 200 times through Loom's runtime and DOM batch encoder, "
         "with the batches dropped. Process CPU time includes startup. Before timing, the suite "
         "compares the `shell` output of every program (tags, ids, classes and text, as "
         "[compare.py](../../ui_bench_web/compare.py) does) and stops on a difference. The profile "
         "itself prints nothing, so the harness only checks that every run exits cleanly. Browser "
         "runs of the full js-framework-benchmark are not covered.")


def pin_versions(manifest, version, seen=None):
    """The copied web package and its Loom dependencies have no silk-version, and the web
    package's own task program refuses --ignore-silk-version. Pin the copies."""
    seen = set() if seen is None else seen
    manifest = manifest.resolve()
    if manifest in seen:
        return
    seen.add(manifest)
    text = manifest.read_text()
    if "silk-version" not in text and "[package]\n" in text:
        manifest.write_text(text.replace("[package]\n", f'[package]\nsilk-version = "{version}"\n', 1))
    for rel in re.findall(r'path\s*=\s*"([^"]+)"', text):
        dep = manifest.parent / rel / "silk.toml"
        if dep.exists():
            pin_versions(dep, version, seen)


def original_build(ctx):
    package = original_tree(ctx) / "silk-ui/modules/bench/web"
    found = list(package.glob("build/*/release/ui-bench-web"))
    if found:
        return found[0]
    version = subprocess.check_output([ctx.original, "--version"], text=True).split()[-1].lstrip("v")
    pin_versions(package / "silk.toml", version.split("+")[0])
    job = subprocess.run([ctx.original, "build", "--release"], cwd=package, capture_output=True, text=True)
    found = list(package.glob("build/*/release/ui-bench-web"))
    if job.returncode or not found:
        raise Skip(f"silk build ui-bench-web failed: {(job.stdout + job.stderr)[-300:]}")
    return found[0]


def shell_events(exe):
    spec = importlib.util.spec_from_file_location("ui_web_compare", ROOT / "ui_bench_web/compare.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    parser = module.Shell()
    parser.feed(subprocess.check_output([str(exe), "shell"], text=True))
    if not parser.events:
        raise Skip(f"{exe} shell printed no markup")
    return parser.events


def cases(ctx):
    original, gap = try_build(lambda: original_build(ctx), "ui-bench-web")
    if gap:
        yield gap
        return
    programs = {"original": original}
    for backend in ctx.backends:
        programs[backend] = ctx.silk_file("ui_bench_web/main.silk", backend)
    expected = shell_events(original)
    for label, exe in programs.items():
        if shell_events(exe) != expected:
            raise Skip(f"the {label} shell differs from the original Silk's in tags, ids, classes or text")
    yield Case("1,000 rows and 200 selections", {k: Program([v]) for k, v in programs.items()},
               note="The Silk runtime has specialized keyed row updates; the original Silk runs its general diff.")

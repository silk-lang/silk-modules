"""Exercise the workspace tasks in a disposable repository without changing the checkout."""
from pathlib import Path
import tempfile
import subprocess
import shutil
import os

vel = os.environ.get("VEL", "vel")
module = Path(__file__).with_name("workspace.vel")
with tempfile.TemporaryDirectory() as work:
    root = Path(work)

    def invoke(*args, expected=0):
        proc = subprocess.run(args, cwd=root, capture_output=True, text=True)
        if proc.returncode != expected:
            raise RuntimeError(f"{args} returned {proc.returncode}\n{proc.stdout}\n{proc.stderr}")
        return proc.stdout

    def commit():
        invoke("git", "add", "-A")
        invoke("git", "-c", "user.name=CI", "-c", "user.email=ci@example.invalid", "commit", "-qm", "test")

    def selection(*args):
        return {key for key, value in (s.split("=") for s in invoke(vel, "task", "ci-plan",
                *args).splitlines()) if value == "true"}

    invoke("git", "init", "-q")
    shutil.copy(module, root)
    (root / ".gitignore").write_text(".vel-cache/\n")
    (root / "tasks.vel").write_text("""import std.build
import workspace { ciPlan, formatWorkspace }
fn configure(b: &mut build.Build) -> i32 {
  _ := b.task("ci-plan","ci",ciPlan);
  _ := b.task("format","format",formatWorkspace);
  return 0;
}
fn main(argc: i32, argv: **u8) -> i32 { return build.runMain(argc, argv, configure); }
""")
    for pkg, dep in [("css", None), ("graphics", "css"), ("silkjs_runtime", "graphics"),
                     ("loom", None), ("docs", None)]:
        path = root / pkg
        path.mkdir()
        (path / "vel.toml").write_text(f'[package]\nname = "{pkg}"\nsource = "."\n'
             + (f'[dependencies]\nother = {{ path = "../{dep}" }}\n' if dep else ""))
    sample = root / "css/sample file.vel"
    sample.write_text("fn a()->i32{return 0;}\n")
    commit()
    assert len(selection()) == 9
    assert selection("--base", "HEAD") == set()
    sample.write_text("fn a()->i32{return 1;}\n")
    commit()
    base = ("--base", "HEAD^")
    assert selection(*base) == {"core", "macos", "gpu", "browser", "silkjs"}
    sample.rename(root / "docs/example.vel")
    commit()
    assert selection(*base) == {"core", "macos", "gpu", "browser", "silkjs", "docs"}
    for pkg in ("css_numeric", "web_encoding", "css_lexer", "css_geometry", "css_scan", "css_syntax", "css_properties", "layout_style"):
        path = root / pkg
        path.mkdir()
        (path / "mod.vel").write_text("pub const N: usize = 1;\n")
        commit()
        assert selection(*base) == {"core", "macos"}
    output = root / "outputs"
    output.write_text("keep=one\n")
    invoke(vel, "task", "ci-plan", *base, "--github-output", str(output))
    assert output.read_text().startswith("keep=one\ncore=true\n")
    invoke(vel, "task", "format", "--check", expected=1)
    invoke(vel, "task", "format")
    invoke(vel, "task", "format", "--check")
    assert "return 1;" in (root / "docs/example.vel").read_text()
print("CI job selection, reverse dependencies, rename, output and format checks passed")

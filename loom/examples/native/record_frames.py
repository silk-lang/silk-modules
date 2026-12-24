"""Record real stats and frames replies from the original Silk DevTools test.

This builds a temporary, headless copy. It changes no file in modules.
The original tree and pixel assertions still have to pass before recording.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent


def change(path, old, new):
    text = path.read_text()
    if text.count(old) != 1:
        raise ValueError(f"{path} does not match expected instrumentation point {old!r}")
    path.write_text(text.replace(old, new))


def prepare(source, root):
    for name in ("silk-ui", "lib", "loom"):
        shutil.copytree(source / name, root / name, ignore=shutil.ignore_patterns("build", ".git"))
    dev = root / "loom/modules/devtools"
    # The unrelated embedded-window tests link Wayland, X11 and Dawn.
    # The reference CPU scene uses none of those dependencies.
    for path in (dev / "silk.toml", dev / "tests/silk.toml"):
        lines = path.read_text().splitlines(True)
        path.write_text("".join(line for line in lines if not line.startswith(("window =", "ui_tree_window ="))))
    change(dev / "silk.toml", ', "embedded", "group"', "")
    lib = dev / "src/lib.silk"
    code = lib.read_text()
    lib.write_text(code[:code.index("pub import embedded")] + code[code.index("pub import theme"):])
    change(dev / "tests/src/tests.silk", "import embedded as _embedded", "")
    for name in ("src/embedded.silk", "src/group.silk", "tests/src/embedded.silk"):
        path = dev / name
        path.rename(path.with_suffix(".unused"))

    inspected = dev / "tests/src/inspected.silk"
    change(inspected, "pub requests: u64,", "pub requests: u64,\n  pub wire: String,")
    change(inspected, "requests: 0,", "requests: 0,\n      wire: String.make(),")
    collect = "    if run self.numbering.collect(id, &mut reply) |> Effect.provideMut<Channel>(&mut self.client) {"
    change(inspected, collect, collect + r'''
      if String.contains(line, "\"stats\"") || String.contains(line, "\"frames\"") {
        run self.wire.append(line)
        run self.wire.append("\n")
        run self.wire.append(String.view(&reply))
        run self.wire.append("\n")
      }''')
    golden = dev / "tests/src/goldens.silk"
    change(golden, "text: &mut String) -> Pixmap", "text: &mut String, wire: &mut String) -> Pixmap")
    script = "  run script(index, &mut app, &mut tree)"
    change(golden, script, script + "\n  run wire.append(String.view(&app.wire))")
    change(golden, "  let pixels = run draw(index, &collection, &mut described)", """  let mut wire = String.make()
  let pixels = run draw(index, &collection, &mut described, &mut wire)
  let wireFile = run Path.join(&directory, "wire.jsonl")
  run FileSystem.writeFile(&wireFile, String.utf8Bytes(String.view(&wire)))""")
    return dev / "tests"


def extract(wire):
    # The initial sync issues its own stats request before the two clicks.
    # Keep only the final pair of replies and preserve key ordering.
    lines = wire.read_bytes().splitlines()
    responses = {}
    for request, reply in zip(lines[::2], lines[1::2], strict=True):
        if not json.loads(reply)["ok"]:
            raise ValueError("unsuccessful inspector reply")
        responses[json.loads(request)["cmd"]] = reply
    return responses["stats"] + b"\n" + responses["frames"] + b"\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=HERE.parents[3] / "modules")
    parser.add_argument("--silkc", default="silk")
    parser.add_argument("--output", type=Path, default=HERE / "frames.jsonl")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        tests = prepare(args.source, root)
        env = os.environ.copy()
        env.pop("SILK_UPDATE_GOLDENS", None)
        subprocess.run(
            [args.silkc, "test", "--filter", "goldenDevtoolsFrames", "--ignore-silk-version",
             "--backend", "llvm", "--debug", "false", "--cache-dir", root / "cache", "--progress", "plain"],
            cwd=tests, env=env, check=True,
        )
        args.output.write_bytes(extract(tests / "goldens/wire.jsonl"))


if __name__ == "__main__":
    main()

"""Compare native Gallery, Counter, Todo, Notes, Mirror and navigation trees and CPU images with the original Silk goldens.

Notes, Mirror and the navigation reader have no upstream goldens; oracle/ holds the same describe text and CPU
images made by the original Silk (oracle/oracle.silk inside upstream loom/tests,
oracle/navigation_oracle.silk inside loom-navigation/tests)."""
import argparse
from difflib import unified_diff
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageChops


HERE = Path(__file__).resolve().parent
SCENES = (
    "gallery-start", "gallery-menu", "gallery-dialog", "gallery-lists",
    "counter-start", "counter-running", "todo-start", "todo-done-filter", "todo-highlight",
    "notes-start", "notes-edited", "notes-asking-dark",
    "mirror-start", "mirror-open", "mirror-second",
    "navigation-loading", "navigation-feed", "navigation-pushing", "navigation-article-loading",
    "navigation-article", "navigation-share",
)
ORACLE = HERE / "oracle"
SOURCE = HERE.parents[3] / "modules/loom/modules"


def compare(key, path, source, tolerance):
    tree = path.with_suffix(".txt")
    expected = source / tree.name
    match = tree.read_bytes() == expected.read_bytes()
    if not match:
        print("".join(unified_diff(
            expected.read_text().splitlines(True), tree.read_text().splitlines(True),
            fromfile=str(expected), tofile=str(tree),
        )))
    with Image.open(source / path.name) as golden, Image.open(path) as actual:
        if golden.size != actual.size:
            raise ValueError(f"{key} dimensions differ")
        counts = ImageChops.difference(
            golden.convert("RGBA"), actual.convert("RGBA")
        ).histogram()
    total = sum(counts)
    over = sum(n for i, n in enumerate(counts) if i % 256 > tolerance)
    mean = sum((i % 256) * n for i, n in enumerate(counts)) / total
    print(f"{key:18} tree {'matched' if match else 'differs'}, "
          f"{over}/{total} channels differ by more than {tolerance} ({over/total:.3%}), mean {mean:.4f}")
    return match and over == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE / "loom-components/tests/goldens")
    parser.add_argument("--examples-source", type=Path, default=SOURCE / "loom/tests/goldens")
    parser.add_argument("--devtools-source", type=Path, default=SOURCE / "devtools/tests/goldens")
    parser.add_argument("--binary", type=Path, default=HERE / ".silk-cache/out/loom_examples_native")
    parser.add_argument("--strict", action="store_true", help="require the upstream two-level channel tolerance")
    parser.add_argument("--exact", action="store_true", help="require identical decoded RGBA values")
    parser.add_argument("--only", help="run only the scenes whose names start with this")
    args = parser.parse_args()
    tolerance = 0 if args.exact else 2
    passed = True
    with tempfile.TemporaryDirectory() as output:
        for key in SCENES:
            if args.only and not key.startswith(args.only):
                continue
            demo, scene = key.split("-", 1)
            source = args.source if demo == "gallery" else args.examples_source
            if key == "todo-highlight":
                source = args.devtools_source
            if demo in ("notes", "mirror", "navigation"):
                source = ORACLE
            flags = [] if demo == "gallery" else [f"--{demo}"]
            name = f"{key}.png"
            path = Path(output) / name
            tree = path.with_suffix(".txt")
            subprocess.run(
                [args.binary.resolve(), "--cpu", *flags, "--scene", scene,
                 "--snapshot", path, "--describe", tree],
                cwd=HERE, check=True, timeout=60,
            )
            passed &= compare(key, path, source, tolerance)
    if (args.strict or args.exact) and not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

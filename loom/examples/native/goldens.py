"""Measure the four native Gallery scenes against the Silk golden PNGs."""
import argparse
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageChops


HERE = Path(__file__).resolve().parent
SCENES = ("start", "menu", "dialog", "lists")
SOURCE = HERE.parents[3] / "modules/loom/modules/loom-components/tests/goldens"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--binary", type=Path, default=HERE / ".vel-cache/out/loom_examples_native")
    parser.add_argument("--strict", action="store_true", help="require the upstream two-level channel tolerance")
    args = parser.parse_args()
    passed = True
    with tempfile.TemporaryDirectory() as output:
        for scene in SCENES:
            name = f"gallery-{scene}.png"
            path = Path(output) / name
            subprocess.run(
                [args.binary.resolve(), "--cpu", "--scene", scene, "--snapshot", path],
                cwd=HERE, check=True, timeout=60,
            )
            with Image.open(args.source / name) as golden, Image.open(path) as actual:
                if golden.size != actual.size:
                    raise ValueError(f"{scene} dimensions differ")
                counts = ImageChops.difference(
                    golden.convert("RGBA"), actual.convert("RGBA")
                ).histogram()
            total = sum(counts)
            over = sum(n for i, n in enumerate(counts) if i % 256 > 2)
            mean = sum((i % 256) * n for i, n in enumerate(counts)) / total
            print(f"{scene:7} {over}/{total} channels differ by more than 2 ({over/total:.3%}), mean {mean:.4f}")
            passed &= over == 0
    if args.strict and not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

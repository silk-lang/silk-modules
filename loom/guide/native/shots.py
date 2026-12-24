"""Draw the guide's pictures with loom-guide-shots and compare them with
the ones upstream docs/shots draws (ui-docs-shots <dir>). expected/ holds
upstream's pictures for the shots that are ported."""
import argparse
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent
SHOTS = (
    "native-hello", "native-search", "native-search-done", "native-swatches", "native-swatches-preview",
    "native-board", "native-album", "native-pad", "native-pad-closing", "native-plans-sheet",
    "tree-card", "tree-card-hover", "tree-clicker", "tree-field", "tree-remote", "tree-window",
)


def compare(name, actual, expected, tolerance, sheet):
    with Image.open(expected) as e, Image.open(actual) as a:
        e = e.convert("RGBA")
        a = a.convert("RGBA")
        if e.size != a.size:
            print(f"{name:28} size {a.size} differs from {e.size}")
            return False
        counts = ImageChops.difference(e, a).histogram()
        if sheet:
            out = Image.new("RGBA", (e.width, e.height * 3), "white")
            out.paste(e, (0, 0))
            out.paste(a, (0, e.height))
            out.paste(ImageChops.difference(e, a).convert("RGB").point(lambda v: 255 - min(255, v * 4)), (0, e.height * 2))
            out.save(Path(sheet) / f"{name}.png")
    total = sum(counts)
    over = sum(n for i, n in enumerate(counts) if i % 256 > tolerance)
    mean = sum((i % 256) * n for i, n in enumerate(counts)) / total
    print(f"{name:28} {over}/{total} channels differ by more than {tolerance} ({over/total:.3%}), mean {mean:.4f}")
    return over == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=HERE / "expected", help="directory upstream ui-docs-shots wrote")
    parser.add_argument("--binary", type=Path, default=HERE / ".silk-cache/out/loom-guide-shots")
    parser.add_argument("--tolerance", type=int, default=2)
    parser.add_argument("--sheet", help="directory for expected/actual/difference sheets")
    parser.add_argument("--strict", action="store_true", help="fail when any picture differs")
    parser.add_argument("names", nargs="*")
    args = parser.parse_args()
    passed = True
    with tempfile.TemporaryDirectory() as out:
        for name in args.names or SHOTS:
            path = Path(out) / f"{name}.png"
            subprocess.run([args.binary.resolve(), name, path], cwd=HERE, check=True, timeout=120)
            passed &= compare(name, path, args.reference / f"{name}.png", args.tolerance, args.sheet)
    if args.strict and not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

"""Cross-check the embedded PNG vectors and run the pinned profile-limit case."""

import argparse
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BYTES = r'"(?:\\x[0-9a-f]{2})+"'


def cases(source):
    entries = re.split(r"^test effect fn (\w+)\(", source.read_text(), flags=re.M)
    return dict(zip(entries[1::2], entries[2::2]))


def vectors(directory):
    good = cases(directory / "png_decode_tests.silk")
    bad = cases(directory / "png_invalid_tests.silk")
    if (len(good), len(bad)) != (33, 29):
        raise ValueError("Expected the 33 valid and 29 invalid PNG cases at f87d615")
    source = (ROOT / "codec/vectors.silk").read_text()
    embedded = dict(re.findall(r"  // (\w+)\n  if \(!((?:in)?valid\([^)]*\))", source))
    for name, body in good.items():
        image, pixels = re.findall(BYTES, body)
        width, height = re.search(r",\s*(\d+),\s*(\d+),\s*\)", body).groups()
        if embedded.pop(name) != f"valid({image}, {pixels}, {width}, {height})":
            raise ValueError(f"Different image, pixels or dimensions in {name}")
    limit, = re.findall(BYTES, bad.pop("profileInflationBomb"))
    bad.pop("truncatedAtEveryByte")
    for name, body in bad.items():
        if name == "apngDefaultPartial":
            body, helper = body.split("effect fn allTruncations()")
            truncated, = re.findall(BYTES, helper)
            if f"var data: str = {truncated}" not in source:
                raise ValueError("Different truncation fixture")
        image, = re.findall(BYTES, body)
        if embedded.pop(name) != f"invalid({image})":
            raise ValueError(f"Different input in {name}")
    if embedded:
        raise ValueError(f"Unexpected cases {list(embedded)}")
    # Only byte escapes from the pinned input are interpolated. Keep the
    # large profile-limit test out of the normal incremental suite.
    return source + f"""
fn main() -> i32 {{
  var status = check()
  if (status != 0) return status
  return invalid({limit}) ? 0 : 152
}}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("modules", type=Path)
    parser.add_argument("--silk", default="silk")
    args = parser.parse_args()
    program = vectors(args.modules / "lib/graphics/modules/codec/src")
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        entry = Path(tmp) / "vectors.silk"
        entry.write_text(program)
        exe = Path(tmp) / "verify"
        for backend in ("direct", "llvm"):
            subprocess.run([args.silk, "--root", ROOT, f"--backend={backend}", "-O3",
                            "--cfg", "allocChecks", "-o", exe, entry], check=True)
            subprocess.run([exe], check=True, timeout=120)
            print(f"{backend} passed 33 valid and 29 invalid PNG cases")


if __name__ == "__main__":
    main()

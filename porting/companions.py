"""Compare tracked non-Silk entries in two Git trees, including submodule pins."""
import argparse
from collections import defaultdict
import csv
from pathlib import Path, PurePosixPath
import subprocess
import sys

FIELDS = ("source_path", "source_manifest", "package", "category", "object_id", "same_content", "silk_directories")
ROOT = Path(__file__).resolve().parents[1]


def entries(root):
    raw = subprocess.check_output(["git", "-C", root, "ls-tree", "-rz", "HEAD"])
    for record in raw.split(b"\0"):
        if not record:
            continue
        meta, name = record.split(b"\t", 1)
        mode, kind, oid = meta.decode("ascii").split()
        yield PurePosixPath(name.decode("utf-8")), kind, oid


def category(path, kind):
    if kind == "commit":
        return "Submodule"
    if path.name in {"silk.toml", "package.json"}:
        return "Manifest"
    ext = path.suffix.lower()
    if ext in {".c", ".h", ".cc", ".cpp", ".hpp", ".m", ".mm", ".s", ".rs", ".swift", ".zig"}:
        return "Native code"
    if ext in {".wgsl", ".metal", ".glsl", ".vert", ".frag", ".hlsl"}:
        return "Shader"
    if ext in {".js", ".cjs", ".mjs", ".jsx", ".ts", ".tsx", ".css", ".html"}:
        return "Web code"
    if ext in {".py", ".sh", ".bash", ".ps1", ".rb", ".bat", ".lua"} or path.name == "Makefile":
        return "Script"
    if ext in {".jpg", ".jpeg", ".png", ".svg", ".webp", ".woff", ".woff2", ".ttf", ".otf", ".ttc", ".gif"}:
        return "Image or font"
    if ext in {".json", ".txt", ".csv", ".bin", ".dat", ".xml"}:
        return "Data"
    if ext in {".md", ".rst"} or path.name.startswith(("LICENSE", "NOTICE")):
        return "Documentation"
    return "Other"


def owner(path, manifests):
    if path in manifests:
        return path
    for directory in path.parents:
        for name in ("silk.toml", "package.json"):
            candidate = directory / name
            if candidate in manifests:
                return candidate
    raise ValueError(f"No catalog entry for {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--silk", type=Path, default=ROOT, help="Silk modules Git checkout")
    args = parser.parse_args()
    with (ROOT / "porting/catalog.csv").open(encoding="utf-8", newline="") as file:
        manifests = {PurePosixPath(r["source_manifest"]): r for r in csv.DictReader(file)}
    same = defaultdict(list)
    for path, kind, oid in entries(args.silk):
        same[kind, oid].append(str(path))
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(FIELDS)
    for path, kind, oid in entries(args.source):
        if path.suffix == ".silk":
            continue
        manifest = owner(path, manifests)
        row = manifests[manifest]
        writer.writerow([path, manifest, row["package"], category(path, kind), oid,
                         " | ".join(same.get((kind, oid), ())), row["silk_directories"]])


if __name__ == "__main__":
    main()

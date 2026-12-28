import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="Embed flow.wgsl for use without external files.")
    parser.add_argument("--check", action="store_true", help="fail if shader.silk is stale")
    base = Path(__file__).resolve().parent
    source = (base / "flow.wgsl").read_text(encoding="utf-8")
    lines = (json.dumps(line) + "\n" for line in source.splitlines(keepends=True))
    embedded = ("pub const FLOW: str =\n" + "".join(lines)).encode("utf-8")

    target = base / "shader.silk"
    if not parser.parse_args().check:
        target.write_bytes(embedded)
    elif not target.is_file() or target.read_bytes() != embedded:
        raise SystemExit("Stale shader.silk. Run python3 liquid_gpu/embed.py.")


if __name__ == "__main__":
    main()

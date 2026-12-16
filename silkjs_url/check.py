"""Compare URL, query string, module metadata and file operations against Node 24."""
import argparse
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    args = parser.parse_args()

    def run(engine):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test ~[]^é#file%?"
            query = subprocess.check_output([engine, HERE / "query.cjs"])
            files = subprocess.check_output([engine, HERE / "files.mjs", path])
            if not query or not files or path.read_bytes() != b'hello world':
                raise SystemExit(f"Missing output from {engine}")
            return (query + files).splitlines()

    expected = run(args.node)
    for runtime in args.runtime:
        actual = run(runtime.resolve())
        if len(actual) != len(expected):
            raise SystemExit(f"Expected {len(expected)} lines, got {len(actual)}")
        for i, (a, b) in enumerate(zip(expected, actual), 1):
            if a != b:
                raise SystemExit(f"{runtime} line {i} expected {a!r}, got {b!r}")
        print(runtime, len(expected), "matching records")


if __name__ == "__main__":
    main()

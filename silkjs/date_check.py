"""Compare calendar operations and selected upstream Date cases against Node."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
DIGEST = "11a3c1dd48600a3dc6fa03b6f1f45c090d017a62cfa03c553848012e8d0b4bb4"
ASSERT = """
function assert(actual, expected) {
  if (arguments.length === 1 ? !actual : !Object.is(actual, expected))
    throw new Error('Expected ' + String(expected) + ', got ' + String(actual));
  console.log(String(actual));
}
"""


def verify(engine, script, zone):
    rows = subprocess.check_output([engine, script], env={**os.environ, "TZ": zone}, timeout=30).splitlines()
    if not rows or rows.pop() != b"done":
        raise SystemExit(f"Incomplete {script.name} run in {engine}")
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtimes", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    parser.add_argument("--modules", type=Path, help="Include test_date() from a modules checkout")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cases = [HERE / "date_cases.cjs"]
        if args.modules:
            source = args.modules / "silkjs/modules/engine/tests/upstream/test_builtin.js"
            data = source.read_bytes()
            if sha256(data).hexdigest() != DIGEST:
                raise SystemExit("Unexpected SilkJS fixture contents")
            script = Path(tmp) / "upstream.cjs"
            script.write_text(ASSERT + "\n".join(data.decode().splitlines()[611:714])
                              + "\ntest_date(); console.log('done');\n")
            cases.append(script)
        for zone in ("UTC", "Europe/Rome", "America/New_York"):
            for case in cases:
                expected = verify(args.node, case, zone)
                for runtime in args.runtimes:
                    rows = verify(runtime.resolve(), case, zone)
                    for i, (a, b) in enumerate(zip(expected, rows), 1):
                        if a != b:
                            raise SystemExit(f"{runtime} {zone} {case.name} line {i} expected {a!r}, got {b!r}")
                    if len(rows) != len(expected):
                        raise SystemExit(f"Expected {len(expected)} records, got {len(rows)}")
                    print(runtime, zone, case.name, len(rows), "matched")


if __name__ == "__main__":
    main()

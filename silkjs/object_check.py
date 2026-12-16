"""Compare Object and Reflect records against Node and the upstream SilkJS fixture."""
import argparse
from hashlib import sha256
from pathlib import Path
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent
DIGEST = "11a3c1dd48600a3dc6fa03b6f1f45c090d017a62cfa03c553848012e8d0b4bb4"
ASSERT = """'use strict';
function assert(actual, expected, label) {
  if (!Object.is(actual, expected) &&
      !(Array.isArray(expected) && JSON.stringify(actual) === JSON.stringify(expected)))
    throw new Error('Unexpected ' + label);
  console.log(label);
}
"""


def records(engine, script):
    result = subprocess.check_output([engine, script], timeout=30).splitlines()
    if not result or result.pop() != b"done":
        raise SystemExit(f"Incomplete {script.name} run in {engine}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtimes", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    parser.add_argument("--modules", type=Path, help="Include test() and test_enum() from SilkJS")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cases = [HERE / "object_cases.cjs", HERE / "array_length_cases.cjs"]
        if args.modules:
            source = args.modules / "silkjs/modules/engine/tests/upstream/test_builtin.js"
            data = source.read_bytes()
            if sha256(data).hexdigest() != DIGEST:
                raise SystemExit("Unexpected SilkJS fixture contents")
            text = data.decode()
            tests = text[text.index("function test()"):text.index("function test_array()")]
            script = Path(tmp) / "upstream.cjs"
            script.write_text(ASSERT + tests + "\ntest(); test_enum(); console.log('done');\n")
            cases.append(script)
        for script in cases:
            expected = records(args.node, script)
            for runtime in args.runtimes:
                rows = records(runtime.resolve(), script)
                for i, (a, b) in enumerate(zip(expected, rows), 1):
                    if a != b:
                        raise SystemExit(f"{runtime} {script.name} line {i} expected {a!r}, got {b!r}")
                if len(rows) != len(expected):
                    raise SystemExit(f"Expected {len(expected)} records, got {len(rows)}")
                print(runtime, script.name, len(rows), "matched")


if __name__ == "__main__":
    main()

"""Verify the local Blob suite and optional pinned Node and SilkJS source fixtures."""
import argparse
from hashlib import sha256
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen


HERE = Path(__file__).resolve().parent
NODE = "https://raw.githubusercontent.com/nodejs/node/e63cab040c09d43ceef8cb35508c40044614e906"
NODE_HASH = "da1e13dd7f96ba6a4ae8650360eaa35022ecf9ff35ca64127ecf00ed64dfc1e8"
SILK_HASH = "3b37ca0856d2bd574e82daa4050e2bdd9be1fcadac9672f02dadef32d2720543"

# Keep complete public-API blocks. Modules internal to the Node test harness,
# workers, fetch, inspect and private stream state are excluded.
NODE_RANGES = [(11, 175), (191, 206), (225, 231), (241, 332), (364, 376),
               (406, 434), (450, 475), (506, 567)]
SILK_RANGES = [(69, 81), (83, 96), (111, 115), (118, 118), (133, 141)]


def blocks(data, digest, ranges):
    if sha256(data).hexdigest() != digest:
        raise SystemExit("Unexpected fixture contents, check the pinned source revision")
    lines = data.decode().splitlines()
    return "\n".join("\n".join(lines[lo - 1:hi]) for lo, hi in ranges)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    parser.add_argument("--upstream", action="store_true", help="Include Node's test-blob.js")
    parser.add_argument("--fixture", type=Path, help="Use a local test-blob.js")
    parser.add_argument("--modules", type=Path, help="Include fs-public-smoke.cjs from this modules checkout")
    args = parser.parse_args()
    scripts = {"local": (HERE / "blob.mjs").read_text()}
    assertions = (HERE / "assertions.cjs").read_text()
    if args.upstream or args.fixture:
        if args.fixture:
            data = args.fixture.read_bytes()
        else:
            with urlopen(NODE + "/test/parallel/test-blob.js", timeout=30) as stream:
                data = stream.read()
        scripts["node"] = assertions + blocks(data, NODE_HASH, NODE_RANGES)
    if args.modules:
        path = args.modules / "silkjs/modules/runtime/tests/fs-public-smoke.cjs"
        scripts["silk"] = assertions + """
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
async function blobChecks(root) {
""" + blocks(path.read_bytes(), SILK_HASH, SILK_RANGES) + """
}
blobChecks(process.argv[2]).then(common.mustCall());
"""

    def run(engine, name, script):
        with tempfile.TemporaryDirectory() as root:
            temp = Path(root)
            driver = temp / (name + (".mjs" if name == "local" else ".cjs"))
            driver.write_text(script)
            arg = temp / "a ~#file%" if name == "local" else temp
            lines = subprocess.check_output([engine, driver, arg], timeout=60).splitlines()
            if not lines or name != "local" and not lines[-1].startswith(b"verified "):
                raise SystemExit(f"Missing verification from {engine} for {name}")
            return lines

    for name, script in scripts.items():
        expected = run(args.node, name, script)
        for runtime in args.runtime:
            actual = run(runtime.resolve(), name, script)
            for i, (x, y) in enumerate(zip(expected, actual), 1):
                if x != y:
                    raise SystemExit(f"{runtime} {name} line {i} expected {x!r}, got {y!r}")
            if len(expected) != len(actual):
                raise SystemExit(f"{runtime} returned {len(actual)} records, expected {len(expected)}")
            print(runtime, name, len(expected) if name == "local" else actual[-1].decode())


if __name__ == "__main__":
    main()

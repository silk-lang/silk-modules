"""Compare runtime cloning against Node and optional source fixtures."""
import argparse
from hashlib import sha256
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen


HERE = Path(__file__).resolve().parent
NODE = "https://raw.githubusercontent.com/nodejs/node/e63cab040c09d43ceef8cb35508c40044614e906/test/"
WPT = "fixtures/wpt/html/webappapis/structured-clone/"
PREFIX = "structured-clone-battery-of-tests"
DIGESTS = {
    PREFIX: "49b8f5cf508fec8475d182afa8102ccd0bca34ae81d371fa0ac923cf3dc03eb4",
    PREFIX + "-with-transferables": "25e16c9b4deba65c6dc11c0a2e554226f63d04ff62468b19885da954a7cf69df",
    "test-structuredClone-domexception": "c1a97ad85c086f66126ed2924247227b52b062f2eb9d968b4d38bfa353f90fbb",
    "test-structuredClone-global": "e2afc985d8806961bf91ec8072077419f40ab15f3352ad296708bcf74afe8e19",
    "test-worker-message-mark-as-uncloneable": "daeb349be1c4bb84e44dbed11c1e02b77c3dae366ae3d90fb3b2c5ee33772e32",
    "test-worker-message-transfer-port-mark-as-untransferable": "76f39ed6247012fa747fbfebfe82a40d5c052d442b114075335bf28f0e1d3882",
}
SILK_HASH = "f1e5dd5ca35e01ad55b2db8daa74ddadd29278d8fdc39f39c542ad6016a570bc"
# Complete blocks for primitives, RegExp, Blob/File, array and object graphs.
RANGES = [(1, 360), (430, 507), (606, 618)]
COMMON = """
const calls = [];
exports.mustCall = function(fn) {
  const ticket = { count: 0 };
  calls.push(ticket);
  return (...args) => { ticket.count++; if (fn) return fn(...args); };
};
process.on('beforeExit', () => {
  for (const ticket of calls) if (ticket.count !== 1) throw new Error('Expected exactly one callback');
  console.log('verified', calls.length);
});
"""
HARNESS = """
let structuredCloneBatteryOfTests, testObjMock;
const self = { Boolean, String, Number, BigInt };
function assert_equals(a,b,label){if(!Object.is(a,b))throw new Error((label||'')+' expected '+String(b)+' got '+String(a))}
function assert_not_equals(a,b,label){if(Object.is(a,b))throw new Error('same '+label)}
function assert_true(a,label){assert_equals(a,true,label)}
function assert_false(a,label){assert_equals(a,false,label)}
function assert_unreached(a){throw new Error(String(a))}
"""
RUN = """
const runner = {structuredClone(value, transfer) {
  return transfer === undefined ? structuredClone(value) : structuredClone(value, {transfer});
}};
(async () => {
  for (const test of structuredCloneBatteryOfTests) {
    await test.f(runner);
    console.log('pass', test.description);
  }
  console.log('done');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1)});
"""


def checked(data, digest):
    if sha256(data).hexdigest() != digest:
        raise SystemExit("Unexpected fixture contents, check the pinned source revision")
    return data.decode()


def upstream(fixtures):
    def read(name):
        if fixtures:
            data = (fixtures / (name + ".js")).read_bytes()
        else:
            directory = WPT if name.startswith(PREFIX) else "parallel/"
            with urlopen(NODE + directory + name + ".js", timeout=30) as stream:
                data = stream.read()
        return checked(data, DIGESTS[name])

    lines = read(PREFIX).splitlines()
    selected = "\n".join("\n".join(lines[lo-1:hi]) for lo, hi in RANGES)
    yield "wpt", HARNESS + selected + "\n" + read(PREFIX + "-with-transferables") + RUN
    for name in DIGESTS:
        if name.startswith(PREFIX):
            continue
        contents = read(name)
        if name.endswith("-global"):
            # Generator syntax is unsupported. Local tests use explicit iterators.
            a = contents.index("// Transfer can be iterable")
            b = contents.index("const blob = new Blob();", a)
            contents = contents[:a] + contents[b:]
        yield name, contents


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    parser.add_argument("--upstream", action="store_true", help="Include Node and WPT fixtures")
    parser.add_argument("--fixtures", type=Path, help="Load the pinned Node fixtures from this directory")
    parser.add_argument("--modules", type=Path, help="Include the SilkJS compatibility test from this checkout")
    args = parser.parse_args()
    cases = {"local": (HERE / "clone.mjs").read_text()}
    if args.upstream or args.fixtures:
        cases.update(upstream(args.fixtures))
    if args.modules:
        path = args.modules / "silkjs/modules/runtime/tests/compat.mjs"
        lines = checked(path.read_bytes(), SILK_HASH).splitlines()
        for index in (81, 83):
            name = lines[index].split("'")[1]
            cases[name] = lines[index].split(chr(96))[1]
        cases["sqlite-changeset-filter"] = (HERE.parent / "silkjs_sqlite/changes.cjs").read_text()

    def run(engine, name, source):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            (root / "common.js").write_text(COMMON)
            (root / "parallel").mkdir()
            driver = root / "parallel" / (name + (".mjs" if name == "local" else ".cjs"))
            driver.write_text(source)
            lines = subprocess.check_output([engine, driver], timeout=30).splitlines()
            if not lines or (name in ("local", "wpt") and lines.pop() != b"done"):
                raise SystemExit(f"Incomplete {name} run from {engine}")
            if name.startswith("test-") and not lines[-1].startswith(b"verified "):
                raise SystemExit(f"Missing callback checks in {name} from {engine}")
            if name == "wpt" and len(lines) != 107:
                raise SystemExit(f"Expected 107 WPT tests, got {len(lines)}")
            return lines

    for name, source in cases.items():
        expected = run(args.node, name, source)
        for runtime in args.runtime:
            actual = run(runtime.resolve(), name, source)
            for i, (x, y) in enumerate(zip(expected, actual), 1):
                if x != y:
                    raise SystemExit(f"{runtime} {name} line {i} expected {x!r}, got {y!r}")
            if len(actual) != len(expected):
                raise SystemExit(f"{runtime} {name} returned {len(actual)} records, expected {len(expected)}")
            print(runtime, name, actual[-1].decode() if name.startswith("test-") else len(actual))


if __name__ == "__main__":
    main()

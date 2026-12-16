"""Compare Node 24 URL constructors and setters on the WPT corpus vendored in Node."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen


REVISION = "e63cab040c09d43ceef8cb35508c40044614e906"
ROOT = f"https://raw.githubusercontent.com/nodejs/node/{REVISION}/test/fixtures/wpt/url/resources"
HASHES = {
    "urltestdata.json": "b8767904d25029a46e0d297e1320ded3a733322f489caa5a482c886fb11e9238",
    "setters_tests.json": "62e4b14bdaddd66b0f7d99bf066aed1c4a588667f4aa97bf26da212134fc24bf",
}
DRIVER = """
for (const [input, base, key, value] of cases) {
  try {
    const url = base == null ? new URL(input) : new URL(input, base);
    if (key) url[key] = value;
    console.log(JSON.stringify([url.href, url.origin, url.protocol, url.username, url.password,
                               url.host, url.hostname, url.port, url.pathname, url.search, url.hash]));
  } catch (e) {
    console.log(JSON.stringify([e.name, e.code]));
  }
}
"""


def load(name, directory):
    if directory:
        data = (directory / name).read_bytes()
    else:
        with urlopen(f"{ROOT}/{name}", timeout=30) as stream:
            data = stream.read()
    if sha256(data).hexdigest() != HASHES[name]:
        raise SystemExit(f"Unexpected contents for {name} at Node revision {REVISION}")
    return json.loads(data)


def cases(directory):
    for row in load("urltestdata.json", directory):
        if isinstance(row, dict):
            yield [row["input"], row.get("base"), None, None]
    for key, rows in load("setters_tests.json", directory).items():
        if key == "comment":
            continue
        for row in rows:
            if isinstance(row, dict):
                yield [row["href"], None, key, row["new_value"]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, nargs="+")
    parser.add_argument("--node", default="node")
    parser.add_argument("--resources", type=Path, help="Local Node test/fixtures/wpt/url/resources directory")
    args = parser.parse_args()
    inputs = list(cases(args.resources))
    with tempfile.TemporaryDirectory() as tmp:
        driver = Path(tmp) / "url-wpt.cjs"
        driver.write_text("const cases = " + json.dumps(inputs) + ";\n" + DRIVER)

        def run(engine):
            lines = subprocess.check_output([engine, driver]).splitlines()
            if len(lines) != len(inputs):
                raise SystemExit(f"{engine} emitted {len(lines)} records for {len(inputs)} cases")
            return [json.loads(line) for line in lines]

        expected = run(args.node)
        for runtime in args.runtime:
            actual = run(runtime.resolve())
            for case, ref, got in zip(inputs, expected, actual):
                if ref != got:
                    raise SystemExit(f"{runtime} differed for {case!r}\nNode {ref!r}\nSilkJS {got!r}")
            print(runtime, len(inputs), "matching URL constructor and setter records")


if __name__ == "__main__":
    main()

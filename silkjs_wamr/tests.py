"""Run the pinned SilkJS runtime's original WebAssembly suites unmodified."""
import argparse
import hashlib
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("binary", type=Path)
parser.add_argument("upstream", type=Path)
args = parser.parse_args()
digests = {
    "wasm-compile-options-smoke.cjs": "52a36830ed0c50d58bfc3574128b48dc094fd895a2e155bcb34f88d6f0287376",
    "wasm-fixtures.cjs": "11308989b894de678bf3cd54c5b114e843e3dfdcfd540f181be7a276ed7f251a",
    "wasm-interruptions.cjs": "ca338089aa9e3932f3c3c6407338ce86e016d8e71e0f70b4322896e93e7817de",
    "wasm-memory-range.cjs": "599a029d1b4af2c145f4ebb3bfe188fdff1244d928af9b3eab20a6ca89c08583",
    "wasm-name-smoke.cjs": "c6885313a66ac5686148136ca74a2c3904ed0f8cc3f145474deae55da63ad0bb",
    "wasm-proposals-smoke.cjs": "dd3f686b94e408edaaaba988e9ee3ac471eaecdc0e2abcd9582b67a5c64f7902",
    "wasm-realms-smoke.cjs": "38a49eaa8dfd2754f8c9b6097214503e8dd0c3292ad4a9f6370c25d79a93b12d",
    "wasm-smoke.cjs": "96c8afea6b54dfabf107ce1a8297dcc3c3ce56cb90392610848a006cd65a285d",
    "wasm-suspension-smoke.cjs": "44124546b9704284d06f62e81789879ce850286b4a94ae7069700ba3b1a434a4",
    "wasm-table64-smoke.cjs": "5d215cc98ef8d6d608ad35a36e74c334b5f8eb6688d4f5f5a129b3a6f722f511",
    "wasm-worker-smoke.cjs": "425abf014f5d964e3bf0ba82c8d0bdd597f3fef2cf4dcac4cc2c6bde338f5306",
}
for name, digest in digests.items():
    path = args.upstream / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise SystemExit(f"Unexpected WebAssembly fixture revision at {path}")

for name in digests:
    if name == "wasm-fixtures.cjs":
        continue
    path = (args.upstream / name).resolve()
    # Check for completion, too. An unresolved promise can exit quietly.
    result = subprocess.run(
        [args.binary.resolve(), "--expose-gc", path],
        check=True, stdout=subprocess.PIPE, text=True, timeout=30
    )
    output = result.stdout.strip()
    if not output.endswith(("passed", ": ok")):
        raise SystemExit(f"{name} did not finish: {output!r}")
    print(output)

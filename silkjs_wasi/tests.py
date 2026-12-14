"""Run the upstream WASI guests and host exit check without rebuilding the fixtures."""
import argparse
import hashlib
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("binary", type=Path)
parser.add_argument("upstream", type=Path)
args = parser.parse_args()
root = args.upstream / "fixtures" / "wasi"
digests = {
    "args-env.wasm": "9a2c4e51d0895e621505f2ad5f8d17351b4ff8cf7c3e9b817902f3a7841c8cdd",
    "empty-reactor.wasm": "86b83c292b6362ce9b0e8b468f00c88186366ca4292be39a7acb5808d9f13d39",
    "exit.wasm": "340e105ca7220f5920debacb7bebd60bcb47f38c31c9510ec67853264e5be890",
    "invalid-pointers.wasm": "eaea5d6870b451454549cec23cf07f103a5370378953aa2d759a673b901d77ae",
    "preopen.wasm": "8b5a8da5ccb505ee1b5926bb90bb49e7291eb07548d9d034ea57ae0ff321ef77",
    "reactor.wasm": "0ca1ef94787e92132add7efc0a2fdfc6c36eda68f41de79e3d36933816c55b0b",
    "smoke.cjs": "05ea432689e6362a7228f446efeea6e4c7fcb8f9ea2327b684b5224c98f2f966",
    "stdio.wasm": "f79450451f219b3bb2508cd23376ce6c09c2d8018c67455761ce9059e7ba4a96",
}
for name, digest in digests.items():
    path = root / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise SystemExit(f"Unexpected WASI fixture revision at {path}")

command = [args.binary.resolve(), (root / "smoke.cjs").resolve()]
run = subprocess.run(command, check=True, stdout=subprocess.PIPE, text=True, timeout=30)
if not run.stdout.strip().endswith("WASI guest and lifecycle smoke fixtures passed"):
    raise SystemExit(f"WASI checks did not finish: {run.stdout!r}")
exit_test = subprocess.run([*command, "--exit-host"], timeout=30)
if exit_test.returncode != 23:
    raise SystemExit(f"Guest exit code {exit_test.returncode}, expected 23")
print(run.stdout.strip(), "and proc_exit propagated status 23")

#!/usr/bin/env python3
"""Build the two embeddings and compare observable results and linked services."""
import argparse
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
VEL = os.environ.get("VEL", "vel")


def expected(native):
    rows = ["add 5", "wasm " + ("object" if native else "undefined"), "lib 42",
            "meta true true", "dlopen ERR_DLOPEN_DISABLED",
            "env EMBED_SMOKE,OPENSSL_CONF fixed /embed-smoke", "setenv EPERM"]
    rows += (["fs function", "read hello from memory", "dir greeting.txt,out.txt 6 false",
              "sqlite 5 true true", "crypto there"] if native else ["fs ERR_UNKNOWN_BUILTIN_MODULE undefined false"])
    return rows + ["cjs helpers", "tick 1", "tick 2", "tick 3",
                   "async " + ("abcdef" if native else "none"), "exit 3",
                   "host: callback returned 42 after its microtask", "host: finished with 3"]


def check(backend, opt, native):
    target = "embed_smoke_wamr" if native else "embed_smoke"
    subprocess.run([VEL, "build", "--target", target, "--backend=" + backend, opt,
                    "--cfg", "allocChecks"], cwd=ROOT, check=True)
    exe = ROOT / ".vel-cache/out" / target
    # Include undefined references to libraries linked dynamically.
    names = {line.split()[-1].split("@")[0]
             for options in ([], ["-D"])
             for line in subprocess.check_output(["nm", *options, exe], text=True).splitlines() if line.split()}
    for sym in ("wasm_runtime_full_init", "SSL_CTX_new", "sqlite3_open_v2",
                "llhttp_init", "nghttp2_session_client_new"):
        if (sym in names) != native:
            raise RuntimeError(f"{target} unexpected link state for {sym}")
    result = subprocess.run([exe], capture_output=True, text=True, timeout=30,
                            env={**os.environ, "EMBED_SMOKE": "ambient", "UNEXPECTED": "extra"})
    if result.returncode != 3 or result.stdout.splitlines() != expected(native) or result.stderr:
        raise RuntimeError(f"{target} exited {result.returncode}\n{result.stdout}\n{result.stderr}")
    print(backend, opt, target, "passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", choices=["direct", "llvm"], action="append")
    parser.add_argument("--core-only", action="store_true")
    args = parser.parse_args()
    for b in args.backend or ["direct", "llvm"]:
        for o in ("-O0", "-O3"):
            check(b, o, False)
            if not args.core_only:
                check(b, o, True)

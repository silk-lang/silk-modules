"""Compare independent Node 24.22.3 and Silk executions of the pinned SilkJS workloads."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, help="silkjs-native executable")
    parser.add_argument("--node", default="node")
    parser.add_argument("--max-steps", type=int, help="instruction budget for long Silk fixture programs")
    parser.add_argument("--modules", type=Path, default=HERE.parents[1] / "modules")
    parser.add_argument("--system-zlib", action="store_true", help="omit the Chromium byte comparisons")
    parser.add_argument("--zstd", action="store_true", help="also run the large codec-only Zstandard suite")
    opts = parser.parse_args()
    tests = opts.modules.resolve() / 'silkjs/modules/runtime/tests'
    runtime = opts.runtime.resolve()

    def compare(source, *args):
        def run(binary):
            flags = []
            if binary == runtime and opts.max_steps:
                flags = ["--max-steps", str(opts.max_steps)]
            out = subprocess.check_output([binary, *flags, source, *args], timeout=300)
            if not out.strip():
                raise SystemExit(f"{binary} gave no output for {source.name}")
            return out.splitlines()

        expected = run(opts.node)
        actual = run(runtime)
        if expected != actual:
            for i, (a, b) in enumerate(zip(expected, actual), 1):
                if a != b:
                    pos = next((j for j in range(min(len(a), len(b))) if a[j] != b[j]), min(len(a), len(b)))
                    detail = slice(max(pos - 40, 0), pos + 100)
                    raise SystemExit(f"{source.name} line {i}, byte {pos}, Node {a[detail]!r}, Silk {b[detail]!r}")
            raise SystemExit(f"{source.name} has {len(actual)} lines, expected {len(expected)}")
        print(source.name, *args, len(actual), "matching lines", flush=True)

    compare(HERE / 'boundaries.mjs')
    fixtures = tests / 'fixtures/zlib'
    compare(fixtures / 'behaviour.cjs')
    if not opts.system_zlib:
        compare(fixtures / 'bytes.cjs')
    for seed in ('7', '99', '2026'):
        compare(fixtures / 'fuzz.cjs', seed)
    subprocess.run([opts.node, tests / 'compression-differential.mjs', runtime], check=True, timeout=300)
    if opts.zstd:
        with tempfile.TemporaryDirectory() as tmp:
            # Use the upstream generator, including its trained dictionary.
            source = (tests / 'compat-zstd.mjs').as_uri()
            generate = f"""
              import {{ register }} from {json.dumps(source)};
              import {{ writeFileSync }} from 'node:fs';
              register((name, src) => writeFileSync(name, src), [], process.cwd());
            """
            subprocess.run([opts.node, '--input-type=module', '-e', generate], cwd=tmp, check=True)
            for program in sorted(Path(tmp).glob('zstd-*.cjs')):
                if program.name not in ('zstd-common.cjs', 'zstd-fetch-content-encoding.cjs'):
                    compare(program)


if __name__ == "__main__":
    main()

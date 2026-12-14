#!/usr/bin/env python3
"""Check the in-process inspector API and adapted upstream smoke sections."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("executable", type=Path)
parser.add_argument("--upstream", type=Path, help="f87d615 runtime/tests directory")
args = parser.parse_args()
exe = args.executable.resolve()


def run(path, expected, *, options=(), timeout=30):
    result = subprocess.run([exe, *options, path], timeout=timeout, check=False, text=True, capture_output=True)
    if result.returncode or result.stdout != expected or result.stderr:
        raise RuntimeError(f"{path.name} output {result.stdout!r} {result.stderr!r}")
    print(path.name, "passed")


def read(name, digest):
    data = (args.upstream / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"{name} must be from the trusted f87d615 checkout")
    return data.decode()


run(Path(__file__).with_name('session.mjs'), 'local session passed\n')
if args.upstream:
    with tempfile.TemporaryDirectory() as work:
        script = Path(work) / 'inspector-in-process.cjs'
        source = read('inspector-smoke.cjs', '710c00c1e71e72f3a5c496ba3a909a4754e76ddf2a53c385f4bbd7a08a7cbdd0')
        # Remove the worker-only import, helper, worker branch and routing
        # assertions. Keep all main-thread assertions, including callbacks,
        # context binding, cache reuse, source identity and breakpoint counts.
        source = source[:source.index('const { Worker,')] + source[source.index('const started ='):]
        source = source[:source.index('function observeWorker(')] + source[source.index('} else {\n  const session = new inspector.Session();') + len('} else '):]
        source = source[:source.index('    globalThis.inspectorOwnerValue')] + source[source.index("    stage('disconnect pending command')"):]
        source = source.replace('inspector callbacks, promises, descriptors, VM, debugger and main-thread routing passed', 'inspector in-process checks passed')
        script.write_text(source)
        run(script, 'inspector-console-once\ninspector in-process checks passed\n')
        source = read('inspector-builtin-source-smoke.cjs', '7965da49e861914ce3c1b262eb3d99741a37cf9fc2b9eb4c9e4c7b01e34a8e19')
        # ESM builtins are separate source units in this host. CommonJS
        # builtins share the bootstrap and do not have individual scripts.
        names = ('fs fs/promises util util/types events path os assert assert/strict buffer '
                 'module console process perf_hooks timers timers/promises vm inspector inspector/promises sqlite')
        imports = ''.join(f"import 'node:{name}';\n" for name in names.split())
        source = source[:source.index('for (const name')] + imports + source[source.index('const session ='):]
        script = Path(work) / 'inspector-builtin-sources.mjs'
        script.write_text(source)
        run(script, 'inspector-builtin-source-smoke ok\n')

        # Run the original profiler consumer with room for its 200,000
        # iterations, two snapshots and a full traversal of the live graph.
        name = 'inspector-profiles-smoke.cjs'
        read(name, '3c6c3b38a3b0cb7731de1b997eeea2556c9b702faf0e3e394933e32f34f255b4')
        run(args.upstream / name, 'inspector native profile consumers passed\n',
            options=('--max-steps', '2000000000'), timeout=180)

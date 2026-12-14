#!/usr/bin/env python3
"""Check the in-process inspector API against original upstream smoke tests."""
import argparse
import hashlib
from pathlib import Path
import subprocess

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
run(Path(__file__).with_name('vm.cjs'), 'VM bindings and diagnostics passed\n',
    options=('--experimental-vm-modules',))
if args.upstream:
    name = 'inspector-smoke.cjs'
    read(name, '710c00c1e71e72f3a5c496ba3a909a4754e76ddf2a53c385f4bbd7a08a7cbdd0')
    run(args.upstream / name, 'inspector-console-once\ninspector callbacks, promises, descriptors, VM, debugger and main-thread routing passed\n')

    name = 'inspector-builtin-source-smoke.cjs'
    read(name, '7965da49e861914ce3c1b262eb3d99741a37cf9fc2b9eb4c9e4c7b01e34a8e19')
    run(args.upstream / name, 'inspector-builtin-source-smoke ok\n')

    name = 'vm-cache-smoke.cjs'
    read(name, 'bcfd988d252d2c2df7c979da887aa5a1ee53d8ea99f995b274ac722171cd1da3')
    run(args.upstream / name, 'Fresh-process VM caches, backing ownership, diagnostics and realm binding smoke passed\n', options=(), timeout=120)

    name = 'vm-diagnostic-offsets-smoke.cjs'
    read(name, 'a3a8d1575a55520f204b7d6a75c64d46073aff36a1335ec965fb60cfa600c465')
    run(args.upstream / name, 'vm-diagnostic-offsets smoke passed\n', options=(), timeout=120)

    name = 'util-call-sites-smoke.cjs'
    read(name, 'b96bf1fe37156e682653e7aaa533f2f56393aed803da37163c8dd774ed978b9d')
    run(args.upstream / name, 'util-call-sites smoke passed\n', options=('--expose-gc',), timeout=120)

    name = 'vm-modules-smoke.cjs'
    read(name, 'c4889b5c7b535556d8cd1e316d9e09d568f6c03c2e92de7a0ca83862822d959c')
    run(args.upstream / name, 'vm modules flag gate: PASS\n', options=(), timeout=120)

    name = 'vm-modules-smoke.cjs'
    read(name, 'c4889b5c7b535556d8cd1e316d9e09d568f6c03c2e92de7a0ca83862822d959c')
    run(args.upstream / name, 'vm modules linking and dynamic imports: PASS\n', options=('--experimental-vm-modules',), timeout=120)

    name = 'vm-sigint-smoke.cjs'
    read(name, '02ab9c9d5d1092f2aa8da3b0b69e1661fc9ba2bec492071a01ebc72e83664e77')
    run(args.upstream / name, 'VM SIGINT execution, nested ownership, waits, listener restoration and worker teardown smoke passed\n', options=(), timeout=120)

    name = 'loader-private-builtins-smoke.cjs'
    read(name, 'b911f9b2d81e09d4f9656afae7813bb96f37c16f28ad6aaf9d98f777b5f78981')
    run(args.upstream / name, 'Private host builtin isolation consumer smoke passed\n', options=('--experimental-vm-modules',), timeout=120)

    name = 'error-stack-smoke.cjs'
    read(name, 'cddc0d2251c7f59efd6e455ecbeeb91e4b941c438943d51bb1de62de577f08e4')
    run(args.upstream / name, 'error stack smoke: ok\n', options=('--expose-gc',), timeout=120)

    name = 'source-maps-smoke.cjs'
    read(name, 'ee1cd4d6b4169193fe4a6bed379c3d383b179095897611f2f1f42c18b834a14b')
    run(args.upstream / name, 'source-maps smoke passed\n', options=(), timeout=120)

    # Run the original profiler consumer with room for its 200,000
    # iterations, two snapshots and a full traversal of the live graph.
    name = 'inspector-profiles-smoke.cjs'
    read(name, '3c6c3b38a3b0cb7731de1b997eeea2556c9b702faf0e3e394933e32f34f255b4')
    run(args.upstream / name, 'inspector native profile consumers passed\n',
        options=('--max-steps', '2000000000'), timeout=180)

    import select
    import sys
    startup = 'inspector-startup-smoke.py'
    transport = 'inspector-transport-smoke.py'
    websocket = 'inspector-websocket-smoke.cjs'
    read(startup, '6168100c50f9a820ea8ffc791da25937b8b5bfde201e91fa1c65293078e83f40')
    read(transport, '8c87d8baea9b662c10ea6106140779648da616613a7029cbcaea39e84aca6714')
    read(websocket, '9e8c5985cfc0b9ccbdb8090a58b65fef3461e2f227bf214526ca1e9f49aca0b9')
    subprocess.run([sys.executable, '-B', args.upstream / startup, exe], check=True, timeout=120)
    with subprocess.Popen([exe, '--max-steps', '2000000000', '--inspect-wait=127.0.0.1:0',
                           '-e', 'setInterval(()=>{},1000)'], stderr=subprocess.PIPE, text=True) as guest:
        try:
            if not select.select([guest.stderr], [], [], 10)[0]:
                raise TimeoutError('Inspector did not publish an endpoint')
            address = guest.stderr.readline().strip()
            if not address.startswith('Debugger listening on ws://127.0.0.1:'):
                raise RuntimeError(address)
            subprocess.run([sys.executable, '-B', args.upstream / transport,
                            address.split()[-1], '--busy', '--pause'], timeout=45, check=True)
        finally:
            guest.kill()
    subprocess.run([exe, args.upstream / websocket, exe], timeout=90, check=True)

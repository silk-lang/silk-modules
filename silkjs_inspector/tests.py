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
if args.upstream:
    name = 'inspector-smoke.cjs'
    read(name, '710c00c1e71e72f3a5c496ba3a909a4754e76ddf2a53c385f4bbd7a08a7cbdd0')
    run(args.upstream / name, 'inspector-console-once\ninspector callbacks, promises, descriptors, VM, debugger and main-thread routing passed\n')

    name = 'inspector-builtin-source-smoke.cjs'
    read(name, '7965da49e861914ce3c1b262eb3d99741a37cf9fc2b9eb4c9e4c7b01e34a8e19')
    run(args.upstream / name, 'inspector-builtin-source-smoke ok\n')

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

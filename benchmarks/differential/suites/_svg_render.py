"""Helper for suites/svg.py: run one SVG render CLI and report its own cost.

    _svg_render.py EXPECTED_SHA256 EXE ARG...

The last ARG after -o is the PNG the renderer writes. Prints the child's CPU
time and peak RSS from wait4, and whether the PNG still has the digest that
was compared against the original Silk when the suite was prepared.
"""
import hashlib
import os
import sys

expected, argv = sys.argv[1], sys.argv[2:]
output = argv[argv.index("-o") + 1]
if os.path.exists(output):
    os.unlink(output)
pid = os.fork()
if pid == 0:
    os.execv(argv[0], argv)
_, status, usage = os.wait4(pid, 0)
if status:
    sys.exit(f"{argv[0]} failed with wait status {status}")
with open(output, "rb") as handle:
    actual = hashlib.sha256(handle.read()).hexdigest()
print("output", "ok" if actual == expected else "changed " + actual)
print("cpu_ns", int((usage.ru_utime + usage.ru_stime) * 1e9))
print("rss_kib", usage.ru_maxrss)

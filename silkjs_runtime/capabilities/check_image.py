"""Exercise both replacing and creating a SILKIMG2 heap snapshot."""
import os
from pathlib import Path
import struct
import subprocess
import tempfile

root = Path(__file__).resolve().parent
silk = os.environ.get("SILK", "silk")
page = 4096
with tempfile.TemporaryDirectory() as work:
    guest = Path(work) / "provider"
    # The provider writes a partial page and adjacent 15- and 16-page runs.
    source = b"""#!/usr/bin/env python3
from pathlib import Path
import sys
if sys.argv[1] != '--silk-write-heap-image': sys.exit(2)
Path(sys.argv[2]).write_bytes(b'A' * 4096 + bytes(15 * 4096) + b'B' * 4096 + bytes(16 * 4096) + b'end')
"""
    # The wrapper execs the provider before the shell reads the binary trailer.
    helper = Path(work) / "helper"
    helper.write_bytes(source)
    helper.chmod(0o700)
    stub = b'#!/bin/sh\nexec "' + bytes(helper) + b'" "$@"\n'
    guest.write_bytes(stub)
    guest.chmod(0o755)
    expected = (stub.ljust(page, b"\0") + b"A" * page + bytes(15 * page) + b"B" * page + b"end"
                + struct.pack("<6Q", (17 << 24) | 16, page, 33 * page + 3, 0, 1, 0x32474D494B4C4953))
    for _ in range(2):
        subprocess.run([silk, "task", "image", "--program", guest], cwd=root, check=True)
        assert guest.read_bytes() == expected
        assert guest.stat().st_mode & 0o777 == 0o755
    # Failed providers must leave the executable intact.
    helper.write_text("#!/bin/sh\nexit 1\n")
    result = subprocess.run([silk, "task", "image", "--program", guest], cwd=root, capture_output=True)
    assert result.returncode and guest.read_bytes() == expected
    assert not list(Path(work).glob("*.stage-*"))
print("SILKIMG2 image, hole boundaries, replacement and failure checks passed")

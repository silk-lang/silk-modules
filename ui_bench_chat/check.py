"""Compare the original scene with reuse enabled and disabled."""
import os
from pathlib import Path
import re
import subprocess
import sys


def run(binary, *flags):
    out = subprocess.check_output([binary, *flags], text=True, timeout=180)
    print(out, end="")
    assert "ui_nodes 30625 text_nodes 13045" in out
    assert "text_ms" in out if "--no-timing" not in flags else "text_ms" not in out
    if "--paint" in flags:
        assert "paint_ms" in out and "shape_calls after paint" in out
    if "--runs" in flags:
        assert "median of 3" in out
    return dict(re.findall(r"(\w+) (0x[0-9a-f]{16}|[0-9]+)", out))


def main():
    os.chdir(Path(__file__).parent)
    backends = sys.argv[1:] or ["direct", "llvm"]
    # ui-bench-chat in modules at f87d615, using the bundled fonts.
    expected = dict(checksum="0x69a01e8ce1e1779f", glyphs="750901", text_fragments="258443")
    for backend in backends:
        subprocess.run([os.environ.get("SILK", "silk"), "build", "--backend=" + backend, "-O3"], check=True)
        binary = Path(".silk-cache/out/ui-bench-chat")
        cached = run(binary, "--paint", "--runs", "3")
        fresh = run(binary, "--no-timing", "--fresh", "--fonts", "fonts")
        assert int(cached["line_cache_hits"]) > 0
        assert int(cached["glyph_cache_hits"]) > 0
        assert int(cached["shaper_calls"]) < int(fresh["shaper_calls"])
        assert int(fresh["glyph_cache_hits"]) == 0
        assert int(fresh["line_cache_hits"]) == 0
        for field, source in expected.items():
            assert cached[field] == fresh[field] == source, (field, cached[field], fresh[field], source)
        for invalid in ("0", "xyz", "257"):
            assert subprocess.run([binary, "--runs", invalid]).returncode == 2


if __name__ == "__main__":
    main()

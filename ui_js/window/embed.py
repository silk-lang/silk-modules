"""Embed the local JS adapter for consumers without filesystem access."""
from pathlib import Path
import json

root = Path(__file__).parent
lines = (root / "bootstrap.js").read_text().splitlines(keepends=True)
lines.extend((root / "media.js").read_text().splitlines(keepends=True))
lines.extend((root / "canvas.js").read_text().splitlines(keepends=True))
lines.extend((root / "bitmap.js").read_text().splitlines(keepends=True))
with (root / "script.vel").open("w") as out:
    print("// Generated with python3 embed.py. Edit bootstrap.js, media.js, canvas.js and bitmap.js.", file=out)
    print("pub fn source() -> str<'static> {", file=out)
    print("  return " + "\n    ".join(json.dumps(line) for line in lines) + ";", file=out)
    print("}", file=out)

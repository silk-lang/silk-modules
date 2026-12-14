"""Embed the checked-in page agent as a UTF-8 Vel string."""
import json
from pathlib import Path

root = Path(__file__).parent
js = (root / "agent/agent.js").read_text()
with (root / "script.vel").open("w") as out:
    print("// Generated from agent/agent.js with python3 embed.py", file=out)
    print("pub fn agentScript() -> str<'static> {", file=out)
    print("  return " + "\n    ".join(json.dumps(line, ensure_ascii=False)
                                   for line in js.splitlines(keepends=True)) + ";", file=out)
    print("}", file=out)

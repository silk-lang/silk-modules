"""Compare the release Silk and Vel UI text tools on the upstream data."""
import argparse
import json
import math
from pathlib import Path
import re
from statistics import median
import subprocess
from urllib.parse import quote


def protocol(case):
    commands = ["font " + f["path"] for f in case["fonts"]]
    commands.extend("fallback " + name for name in case.get("fallbacks", case.get("fallback", [])))
    for st in case["styles"]:
        size = round(st["size"] * 100)
        family = "|".join(st["families"])
        commands.append(f"style {size} {st['weight']} {st['style']} {family}")
    b = case["block"]
    height = round(b["lineHeight"] * 100) if "lineHeight" in b else "normal"
    commands.append(f"block {round(b['width'] * 100)} {b.get('direction', 'ltr')} "
                    f"{b.get('align', 'start')} {height} {b.get('whiteSpace', 'collapse')} 0")

    def emit(items):
        for item in items:
            if isinstance(item, str):
                commands.append("text " + quote(item))
            else:
                extra = f" {item['bidi']} {item['direction']}" if "bidi" in item else ""
                commands.append(f"open {item['style']}{extra}")
                emit(item["content"])
                commands.append("close")

    emit(case["content"])
    commands.append("close")
    return "\n".join(commands) + "\n"


def compare_cli(modules, programs):
    ui = modules / "silk-ui"
    cases = json.loads((ui / "modules/text/tests/chrome/cases.json").read_text())
    total = 0
    for case in cases:
        source = protocol(case)
        expected = None
        for program in programs:
            output = subprocess.check_output([program], cwd=ui, input=source, text=True)
            actual = json.loads(output)["texts"]
            if expected is None:
                expected = actual
                total += len(actual)
                continue
            fixture = case["name"]
            if len(expected) != len(actual):
                raise ValueError(f"{program} {fixture} run count {len(actual)} vs {len(expected)}")
            for i, (ref, run) in enumerate(zip(expected, actual)):
                for key, value in ref.items():
                    tolerance = .001 if key in ("x", "y", "width", "height") else 0
                    if not math.isclose(value, run[key], abs_tol=tolerance, rel_tol=0):
                        raise ValueError(f"{program} {fixture} #{i} {key} {run[key]} vs {value}")
    print(f"{len(cases)} fixtures and {total} runs agree within 0.001 CSS px")


def compare_bench(modules, programs, rounds):
    corpus = modules / "lib/fonts/modules/shape/bench/corpora/latin-prose.txt"
    font = modules / "silk-ui/modules/text/tests/fonts/NotoSans-Regular.subset.ttf"
    print("Medians in argument order", *programs)
    for mode, count in (("mount", 512), ("labels", 4096), ("stream", 512), ("cold", 0)):
        args = ["Noto Sans", corpus, str(count), font] if count else ["DejaVu Sans"]
        timings = [[] for _ in programs]
        checks = set()
        for iteration in range(rounds):
            for offset in range(len(programs)):
                i = (iteration + offset) % len(programs)
                raw = subprocess.check_output([programs[i], mode, *args], text=True)
                if count:
                    checks.add(raw.split(" checksum ")[1].strip())
                else:
                    checks.add(raw.split(" find-ms ")[0] + " glyphs " + raw.split(" glyphs ")[1].strip())
                if mode == "stream":
                    elapsed = float(re.findall(r"us/append ([0-9.]+)", raw)[-1])
                elif mode == "cold":
                    elapsed = sum(map(float, re.findall(r"-ms ([0-9.]+)", raw)))
                else:
                    elapsed = float(raw.split(" ms ")[1].split()[0])
                timings[i].append(elapsed)
        if len(checks) != 1:
            raise ValueError(f"{mode} results differ across programs or iterations {checks}")
        print(mode, count, "us/append" if mode == "stream" else "ms",
              *(round(median(t), 2) for t in timings), checks.pop())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--modules", type=Path, default=Path("../modules"))
    parser.add_argument("--cli", nargs="+", type=Path, help="Silk CLI followed by Vel builds")
    parser.add_argument("--bench", nargs="+", type=Path, help="Silk benchmark followed by Vel builds")
    parser.add_argument("--rounds", type=int, default=7)
    args = parser.parse_args()
    if not (args.cli or args.bench) or args.rounds < 1:
        parser.error("Pass --cli or --bench and use at least one round")
    for programs in (args.cli, args.bench):
        if programs and len(programs) < 2:
            parser.error("Pass at least two binaries per comparison")
    modules = args.modules.resolve()
    if args.cli:
        compare_cli(modules, [p.resolve() for p in args.cli])
    if args.bench:
        compare_bench(modules, [p.resolve() for p in args.bench], args.rounds)


if __name__ == "__main__":
    main()

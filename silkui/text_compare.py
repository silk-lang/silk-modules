"""Compare the release original Silk and Silk UI text tools on the upstream data."""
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


def compare_cases(ui, cases, programs):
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
    return total


def compare_cli(modules, programs):
    ui = modules / "silk-ui"
    cases = json.loads((ui / "modules/text/tests/chrome/cases.json").read_text())
    total = compare_cases(ui, cases, programs)
    print(f"{len(cases)} fixtures and {total} runs agree within 0.001 CSS px")


# Whole shaping corpora, one paragraph per line, wrapped at several widths.
# The fonts are the subsets the Chrome fixtures use; text they do not cover
# still has to fall back and measure the same way in both programs.
FONTS = "modules/text/tests/fonts/"
CORPORA = (
    ("latin-prose", "ltr", ["Noto Sans"]),
    ("arabic", "rtl", ["Amiri"]),
    ("mixed", "ltr", ["Noto Sans", "Amiri", "M PLUS 1p"]),
    ("cjk", "ltr", ["M PLUS 1p"]),
    ("devanagari", "ltr", ["Noto Sans"]),
    ("scripts", "ltr", ["Noto Sans", "Amiri", "M PLUS 1p"]),
    ("emoji", "ltr", ["Noto Sans"]),
    ("code", "ltr", ["Noto Sans"]),
    ("ui-labels", "ltr", ["Noto Sans"]),
)


def corpus_cases(modules):
    corpora = modules / "lib/fonts/modules/shape/bench/corpora"
    fonts = [{"path": FONTS + "NotoSans-Regular.subset.ttf", "family": "Noto Sans"},
             {"path": FONTS + "Amiri-Regular.subset.ttf", "family": "Amiri"},
             {"path": FONTS + "MPLUS1p-Regular.subset.ttf", "family": "M PLUS 1p"}]
    cases = []
    for name, direction, families in CORPORA:
        lines = [l for l in (corpora / f"{name}.txt").read_text().splitlines() if l.strip()]
        for i, line in enumerate(lines):
            for width in (90, 220, 600):
                cases.append({
                    "name": f"{name}:{i + 1}@{width}", "fonts": fonts,
                    "fallbacks": [f for f in ("Noto Sans", "Amiri", "M PLUS 1p") if f not in families],
                    "styles": [{"families": families, "size": 18, "weight": 400, "style": "normal"}],
                    "block": {"width": width, "direction": direction},
                    "content": [line],
                })
    return cases


def line_totals(runs):
    """Per line: glyph count, summed width and the source range it covers."""
    lines = {}
    for r in runs:
        line = lines.setdefault(round(r["y"], 3), [0, 0.0, r["start"], r["end"]])
        line[0] += r["glyphs"]
        line[1] += r["width"]
        line[2] = min(line[2], r["start"])
        line[3] = max(line[3], r["end"])
    return lines


def compare_corpora(modules, programs):
    """Whole corpora must agree line by line: glyphs, width and source range. Run boundaries
    inside a line may differ, because the original Silk itemizes a wrapped line's first token again (see
    TEXT.md); those paragraphs are counted, not failed."""
    ui = modules / "silk-ui"
    cases = corpus_cases(modules)
    exact = 0
    for case in cases:
        source = protocol(case)
        outputs = [json.loads(subprocess.check_output([p], cwd=ui, input=source, text=True))["texts"]
                   for p in programs]
        expected = line_totals(outputs[0])
        same = True
        for program, actual in zip(programs[1:], outputs[1:]):
            lines = line_totals(actual)
            if lines.keys() != expected.keys():
                raise ValueError(f"{program} {case['name']} lines {sorted(lines)} vs {sorted(expected)}")
            for y, ref in expected.items():
                got = lines[y]
                if got[0] != ref[0] or got[2:] != ref[2:] or not math.isclose(got[1], ref[1], abs_tol=.001):
                    raise ValueError(f"{program} {case['name']} line {y} {got} vs {ref}")
            same = same and len(actual) == len(outputs[0]) and all(
                all(math.isclose(v, run[k], abs_tol=.001) for k, v in ref.items())
                for ref, run in zip(outputs[0], actual))
        exact += same
    print(f"{len(cases)} corpus paragraphs agree line by line within 0.001 CSS px; "
          f"{exact} also split into the same runs")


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
    parser.add_argument("--cli", nargs="+", type=Path, help="Silk CLI followed by Silk builds")
    parser.add_argument("--bench", nargs="+", type=Path, help="Silk benchmark followed by Silk builds")
    parser.add_argument("--corpora", nargs="+", type=Path,
                        help="Silk CLI followed by Silk builds, on whole shaping corpora")
    parser.add_argument("--rounds", type=int, default=7)
    args = parser.parse_args()
    if not (args.cli or args.bench or args.corpora) or args.rounds < 1:
        parser.error("Pass --cli, --corpora or --bench and use at least one round")
    for programs in (args.cli, args.bench, args.corpora):
        if programs and len(programs) < 2:
            parser.error("Pass at least two binaries per comparison")
    modules = args.modules.resolve()
    if args.cli:
        compare_cli(modules, [p.resolve() for p in args.cli])
    if args.corpora:
        compare_corpora(modules, [p.resolve() for p in args.corpora])
    if args.bench:
        compare_bench(modules, [p.resolve() for p in args.bench], args.rounds)


if __name__ == "__main__":
    main()

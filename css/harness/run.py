#!/usr/bin/env python3
"""Differential runner: feeds the corpus to the original Silk oracle and the Silk driver and
compares their answers exactly.

  python3 css/harness/run.py [--build] [--only SUBSTRING] [--json FILE] [--examples N]
                             [--oracle PATH] [--silk PATH] [FILE...]

FILE defaults to every css/harness/corpus/*.txt. --only keeps requests whose
escaped line contains SUBSTRING (an operation name such as "sheet\t" works too).
--build rebuilds both drivers first (needs `source /home/user/env.sh`).
"""
import argparse
import collections
import glob
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ORACLE_DIR = os.environ.get("CSS_ORACLE_DIR", os.path.join(HERE, "oracle"))
ORACLE = os.path.join(ORACLE_DIR, "build/x86_64-unknown-linux-gnu/release/css-oracle")
SILK = os.path.join(ROOT, "build/css/harness-driver")
END = b"@@END"


def build(oracle_dir, silk_out):
    subprocess.run(["original", "build", "--release"], cwd=oracle_dir, check=False)
    os.makedirs(os.path.dirname(silk_out), exist_ok=True)
    subprocess.run(["silk", "--root", ".", "--backend=llvm", "-O2", "-o", silk_out,
                    "css/harness/main.silk"], cwd=ROOT, check=True)


def run_driver(exe, lines, timeout=600):
    """Answers for each request. A crash marks that request and resumes after it."""
    answers = []
    i = 0
    while i < len(lines):
        payload = ("\n".join(lines[i:]) + "\n").encode("utf-8")
        try:
            proc = subprocess.run([exe], input=payload, capture_output=True, timeout=timeout)
            out = proc.stdout
            code = proc.returncode
        except subprocess.TimeoutExpired as e:
            out = e.stdout or b""
            code = "timeout"
        parts = out.split(END + b"\n")
        done = parts[:-1]
        for p in done:
            answers.append(p.decode("utf-8", "replace"))
        i += len(done)
        if i < len(lines) and code not in (0,):
            answers.append("!crash %s\n" % code)
            i += 1
        elif i < len(lines):
            answers.append("!no-answer\n")
            i += 1
    return answers


NUMBER = re.compile(r"-?\d+(?:\.\d+)?(?:e[+-]?\d+)?")


def rounded(text):
    def r(m):
        try:
            v = float(m.group(0))
        except ValueError:
            return m.group(0)
        return "%.4g" % v
    return NUMBER.sub(r, text)


def first_word(line):
    line = line.strip()
    if line.startswith("["):
        return line.split("]")[0] + "]"
    return line.split(" ")[0].split(":")[0] if line else "<empty>"


def categorize(op, a, b):
    """A short label for how the Silk answer b differs from the oracle answer a."""
    ea = a.startswith("!")
    eb = b.startswith("!")
    if "!crash" in b or "!no-answer" in b:
        return "silk-crash"
    if "!crash" in a or "!no-answer" in a:
        return "oracle-crash"
    if ea and not eb:
        return "oracle-error %s" % a.split("\n")[0]
    if eb and not ea:
        return "silk-error %s" % b.split("\n")[0]
    if ea and eb:
        return "error-kind %s vs %s" % (a.split("\n")[0], b.split("\n")[0])
    la = a.rstrip("\n").split("\n")
    lb = b.rstrip("\n").split("\n")
    # A line-by-line local label for the first difference.
    for x, y in zip(la, lb):
        if x != y:
            key = first_word(x)
            if first_word(y) != key:
                key = key + "/" + first_word(y)
            if rounded(x) == rounded(y):
                kind = "number-precision"
            elif x.replace(" ", "") == y.replace(" ", ""):
                kind = "whitespace"
            elif x.lower() == y.lower():
                kind = "case"
            elif op in ("sheet", "rule") and "\\n" in x and x.replace("\\n", "").replace(" ", "") == y.replace("\\n", "").replace(" ", ""):
                kind = "layout"
            else:
                kind = "text"
            return "%s %s" % (key, kind)
    return "line-count %d vs %d" % (len(la), len(lb))


def op_of(line):
    return line.split("\t", 1)[0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="*")
    ap.add_argument("--only")
    ap.add_argument("--json")
    ap.add_argument("--build", action="store_true")
    ap.add_argument("--oracle", default=ORACLE)
    ap.add_argument("--silk", default=SILK)
    ap.add_argument("--examples", type=int, default=1)
    ap.add_argument("--top", type=int, default=40)
    args = ap.parse_args()
    if args.build:
        build(ORACLE_DIR, args.silk)
    files = args.files or sorted(glob.glob(os.path.join(HERE, "corpus", "*.txt")))
    lines = []
    for f in files:
        with open(f, encoding="utf-8") as h:
            for line in h:
                line = line.rstrip("\n")
                if line and (not args.only or args.only in line):
                    lines.append(line)
    # Group by operation so one crashing family does not restart unrelated ones.
    by_op = collections.OrderedDict()
    for line in lines:
        by_op.setdefault(op_of(line), []).append(line)
    stats = collections.OrderedDict()
    categories = collections.Counter()
    examples = collections.defaultdict(list)
    results = []
    for op, group in by_op.items():
        oracle = run_driver(args.oracle, group)
        silk = run_driver(args.silk, group)
        s = stats.setdefault(op, collections.Counter())
        for req, a, b in zip(group, oracle, silk):
            if a == b:
                s["identical"] += 1
                status = "identical"
                cat = None
            else:
                ea, eb = a.startswith("!"), b.startswith("!")
                if ea != eb:
                    s["one-side-error"] += 1
                    status = "one-side-error"
                else:
                    s["different"] += 1
                    status = "different"
                cat = "%s: %s" % (op, categorize(op, a, b))
                categories[cat] += 1
                if len(examples[cat]) < args.examples:
                    examples[cat].append((req, a, b))
            results.append({"request": req, "status": status, "category": cat, "oracle": a, "silk": b})
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump({"stats": stats, "categories": categories.most_common(), "results": results}, f, indent=1)
    total = collections.Counter()
    print("%-10s %9s %9s %9s %9s" % ("op", "total", "identical", "different", "one-side"))
    for op, s in stats.items():
        n = sum(s.values())
        total.update(s)
        print("%-10s %9d %9d %9d %9d" % (op, n, s["identical"], s["different"], s["one-side-error"]))
    print("%-10s %9d %9d %9d %9d" % ("all", sum(total.values()), total["identical"], total["different"],
                                    total["one-side-error"]))
    print("\nMost common difference categories:")
    for cat, n in categories.most_common(args.top):
        print("%6d  %s" % (n, cat))
        for req, a, b in examples[cat]:
            print("        request: %s" % req[:300])
            print("        oracle:  %s" % a.replace("\n", " ⏎ ")[:300])
            print("        silk:     %s" % b.replace("\n", " ⏎ ")[:300])
            la, lb = a.split("\n"), b.split("\n")
            for i, (x, y) in enumerate(zip(la, lb)):
                if x != y:
                    if i > 0:
                        print("        first difference, line %d:" % (i + 1))
                        print("          oracle: %s" % x[:300])
                        print("          silk:    %s" % y[:300])
                    break


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.stderr.close()

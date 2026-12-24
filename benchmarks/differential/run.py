#!/usr/bin/env python3
"""Measure Silk modules against the Silk originals, one subsystem at a time.

    python3 benchmarks/differential/run.py --list
    python3 benchmarks/differential/run.py crdt fonts --cpu 2
    python3 benchmarks/differential/run.py all --rounds 9
    python3 benchmarks/differential/run.py --render

Each subsystem writes results/<subsystem>.json. RESULTS.md is rebuilt from
all result files after every run, so one subsystem can be refreshed alone.
"""
import argparse
import datetime
import importlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import harness  # noqa: E402
from harness import ROOT, Context, Skip  # noqa: E402
import render  # noqa: E402

SUITES = sorted(p.stem for p in (HERE / "suites").glob("*.py") if not p.stem.startswith("_"))


def git_rev(path):
    try:
        return subprocess.check_output(["git", "-C", str(path), "rev-parse", "--short=7", "HEAD"],
                                       text=True, stderr=subprocess.DEVNULL).strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return "unknown"


def tool_version(tool, modules):
    if tool == "original":
        try:
            return subprocess.check_output(["original", "--version"], text=True, cwd=modules,
                                           stderr=subprocess.DEVNULL).split()[-1]
        except (subprocess.CalledProcessError, FileNotFoundError, IndexError):
            return "unknown"
    exe = shutil.which(os.environ.get("SILK", "silk"))
    if not exe:
        return "unknown"
    real = Path(exe).resolve()
    for part in real.parts:
        if part[:1].isdigit() and "-" in part:
            return part
    versions = real.parent.parent / "versions"
    names = sorted(p.name for p in versions.iterdir()) if versions.is_dir() else []
    return names[-1] if len(names) == 1 else os.environ.get("SILK_RELEASE", "unknown")


def cpu_model():
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return platform.processor() or "unknown"


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("suites", nargs="*", help="subsystems to run, or all")
    parser.add_argument("--list", action="store_true", help="list subsystems and exit")
    parser.add_argument("--render", action="store_true", help="only rebuild RESULTS.md")
    parser.add_argument("--modules", type=Path, default=ROOT.parent / "modules",
                        help="checkout of silk-lang/modules (default ../modules)")
    parser.add_argument("--rounds", type=int, default=9)
    parser.add_argument("--cpu", type=int, help="pin every measured process to this logical CPU")
    parser.add_argument("--backend", choices=("direct", "llvm", "both"), default="both")
    parser.add_argument("--case", action="append", help="only cases whose name contains this")
    parser.add_argument("--quick", action="store_true", help="smaller inputs where a suite has them")
    parser.add_argument("--work", type=Path, default=ROOT / "build/differential")
    parser.add_argument("--results", type=Path, default=HERE / "results")
    parser.add_argument("--no-write", action="store_true", help="print results, keep files as is")
    args = parser.parse_args()

    if args.list:
        for name in SUITES:
            module = importlib.import_module(f"suites.{name}")
            print(f"{name:14} {module.TITLE}")
        return 0
    if args.render:
        render.write(args.results, HERE / "RESULTS.md")
        return 0
    selected = SUITES if args.suites in ([], ["all"]) else args.suites
    unknown = [s for s in selected if s not in SUITES]
    if unknown:
        parser.error(f"unknown subsystem {unknown[0]}; choose from {', '.join(SUITES)}")
    if args.rounds < 3:
        parser.error("use at least three rounds")
    modules = args.modules.resolve()
    if not (modules / "silk.toml").exists():
        parser.error(f"{modules} is not a silk-lang/modules checkout; pass --modules")
    silk = shutil.which(os.environ.get("SILK", "silk"))
    original = shutil.which(harness.original_command())
    if not silk or not original:
        parser.error("silk must be on PATH (or set SILK), and the original Silk at ~/.silk-original/bin/silk (or set ORIGINAL_SILK)")
    backends = ("direct", "llvm") if args.backend == "both" else (args.backend,)
    meta = {
        "date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "host": f"{platform.system()} {platform.machine()}, {cpu_model()}",
        "cpu_pin": args.cpu,
        "original": tool_version("original", modules),
        "silk": tool_version("silk", modules),
        "modules_rev": git_rev(modules),
        "silk_modules_rev": git_rev(ROOT),
    }
    failed = False
    for name in selected:
        module = importlib.import_module(f"suites.{name}")
        print(f"== {name}: {module.TITLE}", flush=True)
        work = args.work.resolve() / name
        work.mkdir(parents=True, exist_ok=True)
        ctx = Context(suite=name, modules=modules, work=work, silk=silk, original=original,
                      backends=backends, quick=args.quick)
        report = dict(meta, suite=name, title=module.TITLE,
                      about=getattr(module, "ABOUT", ""), cases=[], skipped=[])
        try:
            cases = list(module.cases(ctx))
        except Skip as reason:
            print(f"  skipped: {reason}", flush=True)
            report["skipped"].append({"name": "(whole suite)", "reason": str(reason).splitlines()[0]})
            cases = []
            failed = True
        for case in cases:
            if isinstance(case, tuple):          # (name, reason) for a case that cannot run here
                report["skipped"].append({"name": case[0], "reason": case[1]})
                print(f"  {case[0]}: skipped, {case[1]}", flush=True)
                continue
            if args.case and not any(part in case.name for part in args.case):
                continue
            print(f"  {case.name}", flush=True)
            try:
                results = harness.run_case(case, args.rounds, args.cpu,
                                           lambda text: None)
            except Skip as reason:
                print(f"    failed: {reason}", flush=True)
                report["skipped"].append({"name": case.name,
                                          "reason": str(reason).splitlines()[0][:300]})
                failed = True
                continue
            report["cases"] += results
            for result in results:
                label = result["name"] if case.rows else ""
                print(f"    {label}  {render.one_line(result)}".rstrip(), flush=True)
        if not args.no_write and not args.case:
            args.results.mkdir(parents=True, exist_ok=True)
            (args.results / f"{name}.json").write_text(json.dumps(report, indent=1) + "\n")
    if not args.no_write:
        render.write(args.results, HERE / "RESULTS.md")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Check reproducibility, every concrete generated reader and wire fixtures."""

import argparse
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from generate import HERE, SOURCE, verify


def exercise(tag, body):
    """Check all public ranges, including empty and truncated array access."""
    arguments = re.search(r"pub fn read\((.*?)\)", body)[1]
    args = ",1" * arguments.count("usize")
    call = tag + ".read"
    if "pub fn minByteRange(" not in body:
        # Valid headers are exercised separately in table_tests.vel. All
        # selectors must reject an incomplete header or unknown feature tag.
        yield f'if (match {call}(""{args}) {{ .Err(_)=>false, _=>true }}) return 10;'
        return
    minimum = re.search(r"pub fn minSize\(\).*?return (\d+)",body)
    if minimum and int(minimum[1]):
        short = int(minimum[1])-1
        yield f"if (match {call}(bytes[..{short}]{args}) {{ .Err(e)=>e.reason!=.OutOfBounds, _=>true }}) return 11;"
    at = "pub fn readAt(" in body
    if at:
        yield f"if (match {tag}.readAt(bytes,~@cast<usize>(0){args}) {{ .Err(e)=>e.reason!=.OutOfBounds, _=>true }}) return 12;"
        sample = f"{tag}.readAt(bytes,7{args})"
    else:
        sample = f"{call}(bytes{args})"
    yield f"item := match {sample} {{ .Ok(m)=>m, _=>{{return 13;}} }};"
    yield f"if (item.offsetData().len!=bytes.len || item.minByteRange().start!={7 if at else 0}) return 14;"
    if not minimum and not at:
        return
    yield "end := item.minByteRange().start;"
    for field in re.findall(r"pub fn (\w+)ByteRange\(",body):
        if field == "min":
            continue
        span = f"item.{field}ByteRange()"
        op = "<" if at else "!="  # Reserved record bytes may have no accessor.
        yield f"if ({span}.start{op}end || {span}.end<{span}.start) return 15;"
        yield f"end = {span}.end;"
        typed = re.search(r"pub fn "+field+r"\(self: &Self\) -> (\S+)",body)
        if not typed:
            continue
        val = f"item.{field}()"
        if typed[1].startswith("Option<"):
            test = "v.len!=0" if "str" in typed[1] else "v!=0"
            yield f"if (match {val} {{ .Some(v)=>{test}, _=>false }}) return 16;"
        elif "str" in typed[1]:
            yield f"if ({val}.len!=({span}.valid(bytes) ? end-{span}.start : 0)) return 17;"
        else:
            yield f"if ({val}!=0) return 18;"
    op = ">" if at else "!="
    yield f"if (end{op}item.minByteRange().end) return 19;"
    yield "if (item.minTableBytes().len!=item.minByteRange().end-item.minByteRange().start) return 20;"


def driver(modules):
    imports = ["import fonts.table_tests"]
    main = ["fn main() -> i32 {", "  bytes: [8320]u8 = {};"]
    cases = []
    count = 0
    for i, (path, code) in enumerate(modules.items()):
        alias = f"schema{i}"
        imports.append(f"import fonts.tables.{Path(path).stem} as {alias}")
        cases.append(f"fn check{i}(bytes: str) -> i32 {{")
        for name, body in re.findall(r"impl<'a> (\w+)<'a> \{(.*?)\n}",code,re.S):
            cases.append(f"  {{ // {name}")
            cases.extend("    "+line for line in exercise(f"{alias}.{name}",body))
            cases.append("  }")
            count += 1
        cases.extend(["  return 0;", "}"])
        main.append(f"  if (check{i}(bytes[..])!=0) return {30+i};")
    main.extend(["  return table_tests.check();", "}"])
    return "\n".join(imports+cases+main)+"\n", count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--backend", choices=["direct","llvm"], action="append")
    args = parser.parse_args()
    modules = verify(args.source, True)
    source, count = driver(modules)
    root = HERE.parents[1]
    compiler = os.environ.get("VEL", "vel")
    (root / "build").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="font-tables-", dir=root / "build") as temp:
        path = Path(temp)
        test = path / "check.vel"
        test.write_text(source)
        for backend in args.backend or ["direct", "llvm"]:
            exe = path / (backend+(".exe" if os.name == "nt" else ""))
            subprocess.run([compiler, "--root", str(root), "--backend="+backend, "-O0",
                            "--cfg", "allocChecks", "-o", str(exe), str(test)], cwd=root, check=True)
            result = subprocess.run([str(exe)],cwd=root)
            if result.returncode:
                error = result.returncode
                name = list(modules)[error-30] if 30 <= error < 30+len(modules) else "table_tests.vel"
                raise SystemExit(f"{backend}: {name} failed ({error})")
            print(f"{backend}: {count} readers and wire fixtures passed", flush=True)


if __name__ == "__main__":
    main()

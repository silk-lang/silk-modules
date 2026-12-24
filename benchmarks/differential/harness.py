"""Shared machinery for the original Silk versus Silk differential benchmarks.

A suite module under suites/ builds its programs and returns Case objects.
The harness runs every program of a case in rotating order, checks that all
of them report the same non-timing result, and records process CPU time,
wall time, peak RSS and any timing the program prints about itself.
"""
from dataclasses import dataclass, field
import hashlib
import os
import re
from pathlib import Path
import shutil
import statistics
import subprocess
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LABELS = ("original", "direct", "llvm")
PROCESS_METRICS = ("cpu_ms", "wall_ms", "rss_mib")


def original_command():
    """The original Silk's `silk`. It is not looked up on PATH, where the current compiler has that name."""
    return os.environ.get("ORIGINAL_SILK", os.path.expanduser("~/.silk-original/bin/silk"))


def optimize_flags(backend):
    """Silk optimization flags for a measured build.

    The original Silk compiles optimized executables for ThinLTO, so the LLVM backend
    links with ThinLTO too. Direct has no link-time optimization.
    """
    return ("-O3", "-flto=thin") if backend == "llvm" else ("-O3",)


class Skip(Exception):
    """A suite or case cannot run on this machine. The message says why."""


@dataclass
class Program:
    argv: list
    cwd: Path | None = None
    env: dict | None = None


@dataclass
class Case:
    """One workload measured on the original Silk and on both Silk backends.

    parse(stdout, stderr) returns (check, metrics). check must be equal for
    every program on every run, and equal to expect when that is given.
    metrics maps a name to a float where lower is better. primary names the
    metric the results table reports: a parsed one or cpu_ms, wall_ms.

    A program that reports several workloads in one run sets rows instead: a
    list of (row name, metric key, unit). Each row becomes a table line named
    "<case name>: <row name>", all measured from the same process runs.
    """
    name: str
    programs: dict
    parse: object = None
    primary: str = "cpu_ms"
    unit: str = "ms"
    expect: object = None
    note: str = ""
    rounds: int | None = None
    timeout: float = 600
    rows: list | None = None


@dataclass
class Context:
    suite: str
    modules: Path
    work: Path
    silk: str
    original: str
    backends: tuple
    quick: bool = False
    env: dict = field(default_factory=dict)

    # Original Silk side ---------------------------------------------------------
    def original_copy(self, *relative, name="original-src"):
        """Copy directories of the original Silk checkout into the work area, keeping
        their relative layout so path dependencies still resolve."""
        target = self.work / name
        for rel in relative:
            src = self.modules / rel
            if not src.exists():
                raise Skip(f"{src} is missing from the original Silk checkout")
            dst = target / rel
            if dst.exists():
                self._pin_original_version(dst)
                continue
            ignore = shutil.ignore_patterns("build", "node_modules", ".cache", ".git")
            if src.is_dir():
                shutil.copytree(src, dst, ignore=ignore, symlinks=True)
            else:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
            self._pin_original_version(dst)
        return target

    def _pin_original_version(self, dst):
        """A copied package leaves its workspace behind, and with it the
        workspace's silk-version. The original Silk builds a package's tasks file even
        with --ignore-silk-version, and refuses a manifest without one, so
        copy the workspace pin into each copied [package] table."""
        workspace = self.modules / "silk.toml"
        if not workspace.exists():
            return
        pin = re.search(r'^silk-version\s*=\s*"([^"]+)"', workspace.read_text(), re.M)
        if not pin:
            return
        manifests = [dst / "silk.toml"] if dst.is_dir() else []
        if dst.is_dir():
            manifests += [p for p in dst.rglob("silk.toml") if p != dst / "silk.toml"]
        for manifest in manifests:
            if not manifest.is_file():
                continue
            text = manifest.read_text()
            if re.search(r"^silk-version\s*=", text, re.M) or not re.search(r"^\[package\]\s*$", text, re.M):
                continue
            text = re.sub(r"^\[package\]\s*$", f'[package]\nsilk-version = "{pin.group(1)}"', text,
                          count=1, flags=re.M)
            manifest.write_text(text)

    def original_build(self, package_dir, binary, args=("--release",), profile="release"):
        """Run silk build in package_dir and return the built executable."""
        package_dir = Path(package_dir)
        found = list(package_dir.glob(f"build/*/{profile}/{binary}"))
        if not found:
            run_checked([self.original, "build", *args, "--ignore-silk-version"], cwd=package_dir,
                        what=f"silk build {package_dir.name}")
            found = list(package_dir.glob(f"build/*/{profile}/{binary}"))
        if not found:
            found = [p for p in package_dir.rglob(binary)
                     if p.is_file() and os.access(p, os.X_OK) and profile in p.parts]
        if len(found) != 1:
            raise Skip(f"silk build in {package_dir} produced {len(found)} files named {binary}")
        return found[0]

    # Silk side ----------------------------------------------------------
    def silk_target(self, package_dir, target, backend, flags=None, out_name=None):
        """silk build --target in a package, copied aside per backend."""
        flags = optimize_flags(backend) if flags is None else flags
        package_dir = (ROOT / package_dir).resolve()
        out = self.work / backend / (out_name or target)
        if out.exists():
            return out
        cmd = [self.silk, "build"]
        if target:
            cmd += ["--target", target]
        cmd += [f"--backend={backend}", *flags]
        run_checked(cmd, cwd=package_dir, what=f"silk build {target or package_dir.name} {backend}")
        built = package_dir / ".silk-cache/out" / (out_name or target)
        if not built.exists():
            raise Skip(f"{built} was not produced")
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(built, out)
        return out

    def silk_file(self, source, backend, root=".", flags=None, extra=()):
        """Compile one entry file the way `silk task bench` does."""
        flags = optimize_flags(backend) if flags is None else flags
        out = self.work / backend / Path(source).with_suffix("").as_posix().replace("/", "-")
        if out.exists():
            return out
        out.parent.mkdir(parents=True, exist_ok=True)
        run_checked([self.silk, "--root", root, f"--backend={backend}", *flags, "-o", str(out),
                     source, *extra], cwd=ROOT, what=f"silk {source} {backend}")
        return out

    def each_backend(self, build):
        return {backend: build(backend) for backend in self.backends}


def run_checked(cmd, cwd=None, what=None, env=None, timeout=3600):
    job = subprocess.run([str(c) for c in cmd], cwd=cwd, env=env, capture_output=True,
                         text=True, timeout=timeout)
    if job.returncode:
        tail = (job.stdout + job.stderr)[-3000:]
        raise Skip(f"{what or cmd[0]} failed with exit {job.returncode}\n{tail}")
    return job


def patch_text(path, old, new, count=1):
    """Replace text in a copied the original Silk source file, failing loudly on drift."""
    text = Path(path).read_text()
    if text.count(old) != count:
        raise Skip(f"{path}: expected {count} occurrence(s) of {old!r}")
    Path(path).write_text(text.replace(old, new))


def digest(data):
    if isinstance(data, str):
        data = data.encode()
    return hashlib.sha256(data).hexdigest()[:16]


def measure(program, cpu, timeout):
    """Run one process to completion. Returns stdout, stderr, process metrics."""
    env = dict(os.environ, LC_ALL="C", TZ="UTC")
    if program.env:
        env.update({k: str(v) for k, v in program.env.items()})

    def pin():
        if cpu is not None:
            os.sched_setaffinity(0, {cpu})

    start = time.monotonic_ns()
    child = subprocess.Popen([str(a) for a in program.argv], cwd=program.cwd, env=env,
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, preexec_fn=pin)
    try:
        out, err = child.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        child.kill()
        child.communicate()
        raise Skip(f"{program.argv[0]} ran longer than {timeout} s")
    wall = (time.monotonic_ns() - start) / 1e6
    # communicate() has reaped the child, so read the totals for all children.
    return out, err, wall, child.returncode


def run_once(program, cpu, timeout):
    import resource
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    out, err, wall, code = measure(program, cpu, timeout)
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    if code:
        raise Skip(f"{program.argv[0]} exited {code}: {err.decode(errors='replace')[-800:]}")
    cpu_ms = (after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime) * 1e3
    return out.decode(errors="replace"), err.decode(errors="replace"), {
        "cpu_ms": cpu_ms, "wall_ms": wall}


def peak_rss_mib(program, cpu, timeout):
    """ru_maxrss of RUSAGE_CHILDREN is a running maximum over all children,
    so peak memory is sampled in a fresh helper process per program."""
    code = ("import os,resource,subprocess,sys\n"
            "cpu=sys.argv[1]\n"
            "if cpu!='-': os.sched_setaffinity(0,{int(cpu)})\n"
            "subprocess.run(sys.argv[2:],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,"
            "stderr=subprocess.DEVNULL)\n"
            "print(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)\n")
    env = dict(os.environ, LC_ALL="C", TZ="UTC")
    if program.env:
        env.update({k: str(v) for k, v in program.env.items()})
    job = subprocess.run(["python3", "-c", code, "-" if cpu is None else str(cpu),
                          *[str(a) for a in program.argv]], cwd=program.cwd, env=env,
                         capture_output=True, text=True, timeout=timeout)
    return int(job.stdout.strip()) / 1024


def quartiles(values):
    if len(values) < 2:
        return values[0], values[0], values[0]
    low, mid, high = statistics.quantiles(values, n=4, method="inclusive")
    return low, mid, high


def run_case(case, rounds, cpu, log):
    labels = [l for l in LABELS if l in case.programs]
    if "original" not in labels or len(labels) < 2:
        raise Skip("needs the original Silk program and at least one Silk backend")
    rounds = case.rounds or rounds
    samples = {l: [] for l in labels}
    reference = None

    def one(label):
        nonlocal reference
        out, err, metrics = run_once(case.programs[label], cpu, case.timeout)
        check = None
        if case.parse:
            check, parsed = case.parse(out, err)
            metrics.update(parsed)
        if case.expect is not None and check != case.expect:
            raise Skip(f"{label} reported {check!r}, expected {case.expect!r}")
        if reference is None:
            reference = (label, check)
        elif check != reference[1]:
            raise Skip(f"{label} reported {check!r} but {reference[0]} reported {reference[1]!r}")
        return metrics

    for label in labels:            # warmup, also the first equivalence check
        one(label)
    for n in range(rounds):
        order = labels[n % len(labels):] + labels[:n % len(labels)]
        for label in order:
            samples[label].append(one(label))
        log(f"    round {n + 1}/{rounds}")
    rss = {l: peak_rss_mib(case.programs[l], cpu, case.timeout) for l in labels}

    names = sorted(set().union(*(s.keys() for group in samples.values() for s in group)))
    result = {"name": case.name, "primary": case.primary, "unit": case.unit, "rounds": rounds,
              "check": None if reference is None else reference[1], "note": case.note,
              "metrics": {}}
    for metric in names:
        row = {}
        for label in labels:
            values = [s[metric] for s in samples[label] if metric in s]
            if len(values) != rounds:
                continue
            low, mid, high = quartiles(values)
            row[label] = {"median": mid, "p25": low, "p75": high}
            if label != "original" and "original" in row:
                base = [s[metric] for s in samples["original"]]
                paired = [v / b for v, b in zip(values, base) if b > 0]
                if paired:
                    low, mid, high = quartiles(paired)
                    row[label]["ratio"] = {"median": mid, "p25": low, "p75": high}
        result["metrics"][metric] = row
    result["metrics"]["rss_mib"] = {l: {"median": rss[l]} for l in labels}
    for label in labels:
        if label != "original" and rss["original"] > 0:
            result["metrics"]["rss_mib"][label]["ratio"] = {"median": rss[label] / rss["original"]}
    if not case.rows:
        return [result]
    results = []
    for row_name, metric, unit in case.rows:
        if metric not in result["metrics"] or "original" not in result["metrics"][metric]:
            raise Skip(f"no {metric} samples for {case.name}: {row_name}")
        keep = {metric: result["metrics"][metric], "rss_mib": result["metrics"]["rss_mib"]}
        results.append(dict(result, name=f"{case.name}: {row_name}" if case.name else row_name,
                            primary=metric, unit=unit, metrics=keep))
    return results

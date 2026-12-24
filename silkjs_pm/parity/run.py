#!/usr/bin/env python3
"""Runs the package manager scenarios against one or two executables.

    python3 run.py --port /path/to/silkjs [--ref /path/to/pm] [-k name] [-v]

With `--ref`, every scenario runs with the original Silk package manager and
with the Silk port, in the same directory and against the same loopback
registry, and everything a user can see is compared after each step: the exit
code, what was printed, the lockfile, package.json, the node_modules tree and
the requests the registry received. Without `--ref`, the port is compared
with the recorded outcome in expected/.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from registry import Registry, tarball  # noqa: E402
import scenarios  # noqa: E402

# Bookkeeping files of an installed tree. Their presence is compared, not their bytes.
OPAQUE = {".linked", ".built"}


def snapshot(root):
    """Every path under the project: kind, link target, content digest and executable bit."""
    lines = []
    for base, dirs, files in os.walk(root):
        dirs.sort()
        rel = os.path.relpath(base, root)
        keep = []
        for name in dirs:
            path = os.path.join(base, name)
            shown = os.path.normpath(os.path.join(rel, name))
            if os.path.islink(path):
                lines.append("%s -> %s" % (shown, os.readlink(path)))
            else:
                lines.append(shown + "/")
                keep.append(name)
        dirs[:] = keep
        for name in sorted(files):
            path = os.path.join(base, name)
            shown = os.path.normpath(os.path.join(rel, name))
            if os.path.islink(path):
                lines.append("%s -> %s" % (shown, os.readlink(path)))
                continue
            mode = "x" if os.stat(path).st_mode & 0o100 else "-"
            if name in OPAQUE and "node_modules" in shown:
                lines.append("%s %s" % (shown, mode))
                continue
            with open(path, "rb") as handle:
                digest = hashlib.sha1(handle.read()).hexdigest()[:12]
            lines.append("%s %s %s" % (shown, mode, digest))
    return sorted(lines)


class Run:
    def __init__(self, exe, program, registry, work):
        self.exe = exe
        self.program = program
        self.registry = registry
        self.work = Path(work)
        self.project = self.work / "project"
        self.home = self.work / "home"
        self.store = self.work / "store"
        self.outside = self.work / "outside"
        self.record = []

    def start(self):
        for path in (self.project, self.home, self.outside):
            path.mkdir(parents=True)
        (self.home / ".npmrc").write_text("registry=%s\n" % self.registry.url)
        tools = self.work / "tools"
        tools.mkdir()
        # A fixed, small PATH: the shell tools and a `node` that is not the runtime under test.
        for tool in ("sh", "cat", "echo", "env", "printf", "pwd", "true", "false", "sort", "ls",
                     "mkdir", "touch", "basename", "dirname", "sed", "grep", "tr", "node", "test",
                     "cp", "rm", "sleep", "head", "tail", "wc", "tar", "gzip", "chmod"):
            found = shutil.which(tool)
            if found:
                os.symlink(found, tools / tool)

    def env(self):
        return {
            "HOME": str(self.home),
            "SILKJS_STORE": str(self.store),
            "PATH": str(self.work / "tools"),
            "LANG": "C",
        }

    def scrub(self, text):
        text = text.replace(str(self.work), "<work>")
        text = text.replace(self.registry.url, "<registry>/")
        text = text.replace("127.0.0.1:%d" % self.registry.port, "<host>")
        lines = []
        for line in text.split("\n"):
            if line.startswith(self.program + ": "):
                line = "<pm>: " + line[len(self.program) + 2:]
            lines.append(line)
        return "\n".join(lines)

    # Steps a scenario can take.
    def write(self, path, content, mode=None):
        target = self.work / path
        target.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, (dict, list)):
            content = json.dumps(content, indent=2) + "\n"
        if isinstance(content, bytes):
            target.write_bytes(content)
        else:
            target.write_text(content.replace("<registry>/", self.registry.url).replace("<work>", str(self.work)))
        if mode is not None:
            target.chmod(mode)

    def remove(self, path):
        target = self.work / path
        if target.is_dir() and not target.is_symlink():
            shutil.rmtree(target)
        elif target.exists() or target.is_symlink():
            target.unlink()

    def age(self, seconds=600):
        """Makes every kept registry document look `seconds` old."""
        if not self.store.exists():
            return
        for base, _, files in os.walk(self.store):
            if "/files" in base or "/index" in base:
                continue
            for name in files:
                path = os.path.join(base, name)
                st = os.stat(path)
                os.utime(path, (st.st_atime - seconds, st.st_mtime - seconds))
                if self.aged(path, seconds):
                    os.utime(path, (st.st_atime - seconds, st.st_mtime - seconds))

    @staticmethod
    def aged(path, seconds):
        # A kept document ends with its time and its length, 20 digits each (documents.silk).
        try:
            with open(path, "rb") as handle:
                data = handle.read()
        except OSError:
            return False
        tail = data[-40:]
        if len(tail) != 40 or not tail.isdigit():
            return False
        stamp = b"%020d" % max(0, int(tail[:20]) - seconds)
        with open(path, "wb") as handle:
            handle.write(data[:-40] + stamp + tail[20:])
        return True

    def cmd(self, *args, cwd="project", label=None, stdin=None, env=None):
        self.registry.take_requests()
        environment = self.env()
        environment.update(env or {})
        done = subprocess.run([self.exe, *args], cwd=self.work / cwd, env=environment,
                              input=stdin, capture_output=True, text=True, timeout=120)
        entry = {
            "step": label or " ".join(args),
            "exit": done.returncode,
            "stdout": self.scrub(done.stdout),
            "stderr": self.scrub(done.stderr),
            "requests": sorted(self.registry.take_requests()),
            "tree": [self.scrub(line) for line in snapshot(self.project)],
        }
        for name in ("sjs.lock", "package.json"):
            path = self.project / name
            entry[name] = self.scrub(path.read_text()) if path.exists() else None
        self.record.append(entry)
        return entry

    def sh(self, script, cwd="project", label=None):
        """Something the scenario itself runs, such as node on an installed file."""
        done = subprocess.run(["sh", "-c", script], cwd=self.work / cwd, env=self.env(),
                              capture_output=True, text=True, timeout=60)
        self.record.append({"step": label or script, "exit": done.returncode,
                            "stdout": self.scrub(done.stdout), "stderr": self.scrub(done.stderr)})


def play(scenario, exe, program, registry, work):
    registry.reset()
    if os.path.exists(work):
        shutil.rmtree(work)
    run = Run(exe, program, registry, work)
    run.start()
    scenario(run, registry)
    return run.record


def differences(name, left, right, verbose):
    found = []
    if len(left) != len(right):
        return ["%s: %d steps against %d" % (name, len(left), len(right))]
    for a, b in zip(left, right):
        for key in a:
            if a[key] == b.get(key):
                continue
            head = "%s [%s] %s" % (name, a["step"], key)
            if not verbose:
                found.append(head)
                continue
            import difflib
            if isinstance(a[key], list):
                x, y = a[key], b.get(key) or []
            else:
                x, y = str(a[key]).split("\n"), str(b.get(key)).split("\n")
            body = "\n".join("    " + line[:300] for line in difflib.unified_diff(x, y, "original", "port", lineterm="", n=0))
            found.append(head + "\n" + body)
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", required=True, help="the SilkJS executable built from Silk")
    parser.add_argument("--ref", help="the original pm executable built from the original Silk")
    parser.add_argument("--record", action="store_true", help="with --ref: write expected/ from the original")
    parser.add_argument("-k", default="", help="only scenarios whose name contains this")
    parser.add_argument("-v", action="store_true", help="show the differing lines")
    args = parser.parse_args()
    registry = Registry()
    base = tempfile.mkdtemp(prefix="sjs-parity-")
    work = os.path.join(base, "w")
    expected = HERE / "expected"
    failed = 0
    total = 0
    try:
        for name, scenario in scenarios.ALL:
            if args.k not in name:
                continue
            total += 1
            ours = play(scenario, os.path.abspath(args.port), os.path.basename(args.port), registry, work)
            file = expected / (name + ".json")
            if args.ref:
                theirs = play(scenario, os.path.abspath(args.ref), os.path.basename(args.ref), registry, work)
                if args.record:
                    expected.mkdir(exist_ok=True)
                    file.write_text(json.dumps(theirs, indent=1) + "\n")
            elif file.exists():
                theirs = json.loads(file.read_text())
            else:
                print("SKIP %s: no recorded outcome" % name)
                continue
            found = differences(name, theirs, ours, args.v)
            if found:
                failed += 1
                print("DIFF %s" % name)
                for line in found:
                    print("  " + line)
            else:
                print("same %s" % name)
    finally:
        shutil.rmtree(base, ignore_errors=True)
    print("%d of %d scenarios match" % (total - failed, total))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

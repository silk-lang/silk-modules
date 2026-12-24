#!/usr/bin/env python3
"""Runs the upstream xbench runner with silk-direct added to its app table.

  python3 runner/xbench_silk.py --xbench ../../../modules/silk-ui/xbench \\
      run --suite cpu --runs 3 --apps silk-direct,silk-direct --scenes feed,wall,stream,churn

--xbench names the upstream xbench directory (default: $XBENCH, else
<silk-modules>/../modules/silk-ui/xbench). The upstream runner is imported unchanged. Results,
mapped-files.json and timelines go under silkui/xbench/results/ (or DIR/results/ with --state DIR)
instead of the upstream results/ directory, so the upstream checkout is never written to; --out still works.
The other apps (silk-direct, ...) are found in the upstream apps/ directory as usual.
"""
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def take(argv, flag, default):
    if flag in argv:
        i = argv.index(flag)
        value = argv[i + 1]
        del argv[i:i + 2]
        return value
    for i, a in enumerate(argv):
        if a.startswith(flag + "="):
            del argv[i]
            return a.split("=", 1)[1]
    return default


def main():
    argv = sys.argv[1:]
    default = os.environ.get("XBENCH") or os.path.join(HERE, "..", "..", "..", "modules", "silk-ui", "xbench")
    xb = os.path.abspath(take(argv, "--xbench", default))
    state = os.path.abspath(take(argv, "--state", HERE))
    runner = os.path.join(xb, "runner")
    if not os.path.exists(os.path.join(runner, "xbench.py")):
        raise SystemExit(f"no xbench runner at {runner} (pass --xbench <upstream>/silk-ui/xbench)")
    sys.dont_write_bytecode = True  # never write __pycache__ into the upstream checkout
    sys.path.insert(0, runner)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import apps  # upstream runner/apps.py
    import xbench  # upstream runner/xbench.py
    import apps_silk

    apps_silk.register(apps)

    # Where the runner writes: results/<suite>.jsonl, results/mapped-files.json, timelines.
    os.makedirs(state, exist_ok=True)
    upstream_versions = xbench.versions

    def versions():
        out = upstream_versions()  # reads the upstream apps/<app>/VERSION files
        try:
            out["silk-direct"] = out["silk-loom"] = open(os.path.join(HERE, "out", "VERSION")).read().strip()
        except OSError:
            pass
        return out

    # The runner writes everything under xbench.XB (results/<suite>.jsonl, results/mapped-files.json,
    # timelines): point it at the state directory. versions() and the session's "xbench" commit
    # still read the upstream tree.
    upstream_git_rev = xbench.git_rev

    def versions_upstream():
        xbench.XB = xb
        try:
            return versions()
        finally:
            xbench.XB = state

    xbench.versions = versions_upstream
    xbench.git_rev = lambda p: upstream_git_rev(xb if p == state else p)
    xbench.XB = state
    sys.argv = [os.path.join(runner, "xbench.py")] + argv
    xbench.main()


if __name__ == "__main__":
    main()

"""The silk-direct and silk-loom entries for the upstream xbench runner's APP_TABLE (runner/apps.py).

silk-direct is launched the way runner/apps.py launches silk-direct in the cpu suite: the scene as
its one argument, SILK_UI_HEADLESS=1 and SILK_UI_BENCH=<frame budget>, the binary's directory as
its working directory, and a fake clock (1/120 s a frame), so only the runner's wall clock times
its frames. It has no gpu suite: there is no window and no GPU path.
"""
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "out")


def register(apps):
    """Add silk-direct and silk-loom to the upstream apps module's APP_TABLE (the same dict xbench.py imported)."""

    def launcher(name):
        def launch(scene, suite, uncapped):
            if suite != "cpu":
                raise SystemExit(f"{name} runs in the cpu suite only (no window, no GPU)")
            binary = os.path.join(OUT, name)
            if not os.path.exists(binary):
                raise SystemExit(f"{name}: no binary at {binary}. Run {os.path.join(HERE, 'build.sh')} first.")
            env = {"SILK_UI_HEADLESS": "1", "SILK_UI_BENCH": "1000000"}
            # files: the binary and its assets (stylesheet, corpus, pictures), evicted for a cold start.
            return apps.Launch([binary, scene], env, cwd=OUT, files=[OUT], fake_clock=True)
        return launch

    # silk-direct ports silk-direct; silk-loom ports silk-loom (a Loom view on the same engine).
    apps.APP_TABLE["silk-direct"] = launcher("silk-direct")
    apps.APP_TABLE["silk-loom"] = launcher("silk-loom")
    return apps.APP_TABLE

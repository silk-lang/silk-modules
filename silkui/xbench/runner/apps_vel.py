"""The vel-direct entry for the upstream xbench runner's APP_TABLE (runner/apps.py).

vel-direct is launched the way runner/apps.py launches silk-direct in the cpu suite: the scene as
its one argument, SILK_UI_HEADLESS=1 and SILK_UI_BENCH=<frame budget>, the binary's directory as
its working directory, and a fake clock (1/120 s a frame), so only the runner's wall clock times
its frames. It has no gpu suite: there is no window and no GPU path.
"""
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "out")


def register(apps):
    """Add vel-direct to the upstream apps module's APP_TABLE (the same dict xbench.py imported)."""

    def vel_direct(scene, suite, uncapped):
        if suite != "cpu":
            raise SystemExit("vel-direct runs in the cpu suite only (no window, no GPU)")
        binary = os.path.join(OUT, "vel-direct")
        if not os.path.exists(binary):
            raise SystemExit(f"vel-direct: no binary at {binary}. Run {os.path.join(HERE, 'build.sh')} first.")
        env = {"SILK_UI_HEADLESS": "1", "SILK_UI_BENCH": "1000000"}
        # files: the binary and its assets (stylesheet, corpus, pictures), evicted for a cold start.
        return apps.Launch([binary, scene], env, cwd=OUT, files=[OUT], fake_clock=True)

    apps.APP_TABLE["vel-direct"] = vel_direct
    return apps.APP_TABLE

"""Runs one xbench app on one scene the way the xbench cpu suite does, without its runner.

    python3 _xbench_drive.py BINARY SCENE

Starts BINARY SCENE with SILK_UI_BENCH and SILK_UI_HEADLESS in the binary's directory, stamps
each `XB` line as it arrives on stderr, stops the app at `XB done` and prints one line per
measure: `nodes N`, `first-paint MS`, and `driver NAME FRAMES MS_PER_FRAME`. Marks and idles
are not timed (the app's clock is fake). Not a suite: the harness skips files starting with _.
"""
import os, re, subprocess, sys, time

binary, scene = sys.argv[1], sys.argv[2]
env = dict(os.environ, ORIGINAL_UI_BENCH="1000000", ORIGINAL_UI_HEADLESS="1")
start = time.monotonic()
child = subprocess.Popen([binary, scene], cwd=os.path.dirname(os.path.abspath(binary)), env=env,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                         text=True, bufsize=1)
nodes, paint, begun, done = None, None, {}, False
out = []
for line in child.stderr:
    now = time.monotonic()
    if nodes is None:
        found = re.search(r"^bench: first frame .* nodes=(\d+)", line)
        if found:
            nodes = int(found[1])
    if not line.startswith("XB "):
        continue
    word = line.split()
    if word[1] == "first-paint":
        paint = (now - start) * 1e3
    elif word[1] == "begin":
        begun[word[2]] = now
    elif word[1] == "end":
        frames = int(word[3])
        out.append(f"driver {word[2]} {frames} {(now - begun[word[2]]) * 1e3 / max(frames, 1):.4f}")
    elif word[1] == "done":
        done = True
        break
child.kill()
child.wait()
if not done or nodes is None or paint is None:
    sys.exit(f"{binary} {scene}: incomplete run (done={done} nodes={nodes} paint={paint})")
print(f"nodes {nodes}")
print(f"first-paint {paint:.3f}")
print("\n".join(out))

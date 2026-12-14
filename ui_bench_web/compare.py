"""Time the native ui-bench-web profile, including process startup and teardown."""
from html.parser import HTMLParser
import random
import statistics
import subprocess
import sys
import time


class Shell(HTMLParser):
    def __init__(self):
        super().__init__()
        self.events = []
        self.skip = False

    def handle_starttag(self, tag, attrs):
        self.skip = tag == "style"
        if not self.skip:
            visible = sorted((k,v) for k,v in attrs if k in ("id","class"))
            self.events.append((tag,visible))

    def handle_endtag(self, tag):
        if not self.skip:
            self.events.append(("/"+tag,[]))
        self.skip = False

    def handle_data(self, data):
        if data.strip() and not self.skip:
            self.events.append(("text",data))


def compare(entries):
    if not entries:
        raise SystemExit("Pass one or more paths to native ui-bench-web executables")
    expected = None
    samples = {}
    for entry in entries:
        parser = Shell()
        parser.feed(subprocess.check_output([entry, "shell"],text=True))
        if not parser.events or (expected is not None and parser.events != expected):
            raise SystemExit("Shell tags, ids, classes or text differ in " + entry)
        expected = parser.events
        samples[entry] = []
    rng = random.Random(73377)
    for trial in range(40):
        rng.shuffle(entries)
        for entry in entries:
            start = time.perf_counter_ns()
            subprocess.run([entry],check=True)
            elapsed = (time.perf_counter_ns()-start)/1e6
            if trial >= 5:
                samples[entry].append(elapsed)
    for entry,times in samples.items():
        low,median,high = statistics.quantiles(times)
        print(f"{entry}    median {median:.3f} ms    p25 {low:.3f}    p75 {high:.3f}")


if __name__ == "__main__":
    compare(sys.argv[1:])

#!/usr/bin/env python3
"""Run a whole Test262 configuration through run-test262 in isolated chunks.

One runner process aborts the full run when a test crashes or hangs. This
driver gives each index range its own serial process, bisects a failing range
down to the single test, and records crashes and timeouts as failures. The
output is a JSON result plus a per-directory table, so two runs can be diffed.

  python3 corpus.py RUNNER -c test262.conf -o results.json [-j 4]
  python3 corpus.py --diff before.json after.json
"""
import argparse, collections, json, os, re, resource, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HEAD = re.compile(r'^(\d+): (\S+\.js)(.*)$')
INCLUDE = re.compile(r'^run-test262: error including (\S+) for ', re.M)
RESULT = re.compile(r'^Result: (\d+)/(\d+) errors?(.*)$', re.M)


def cap(limit):
    # A runaway test must fail on its own rather than take the machine.
    return lambda: resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def execute(args, lo, hi, limit):
    cmd = [args.runner, '-c', args.config, '-e', os.devnull, '-r', '-', '-q', '-T', '1', str(lo), str(hi)]
    try:
        p = subprocess.run(cmd, cwd=args.cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=limit,
                           preexec_fn=cap(args.memory << 20))
        return p.returncode, p.stdout.decode('utf-8', 'replace')
    except subprocess.TimeoutExpired as e:
        return 'timeout', (e.stdout or b'').decode('utf-8', 'replace')


def parse(text):
    """Split a serial report into {index: (path, status, detail)}."""
    out, cur = {}, None
    for line in text.splitlines():
        m = HEAD.match(line)
        if m:
            cur = int(m.group(1))
            out[cur] = [m.group(2), 'skip' if 'SKIPPED' in m.group(3) else 'pass', '']
        elif cur is not None and not line.startswith('Result: '):
            if line.strip() == 'FAILED':
                out[cur][1] = 'fail'
            elif not out[cur][2] and line.strip() and not line.startswith(' time:'):
                out[cur][2] = line.strip()[:200]
    return out


def chunk(args, lo, hi):
    status, text = execute(args, lo, hi, args.timeout + (hi - lo) * 0.5)
    rows = parse(text)
    if status in (0, 1) and RESULT.search(text):
        m = INCLUDE.search(text)
        if not m or not rows:
            return rows
        # A harness file that fails to load ends the process. Count the test
        # and carry on after it.
        last = max(rows)
        rows[last][1:] = ['fail', 'harness: ' + m.group(1)]
        if last < hi:
            rows.update(chunk(args, last + 1, hi))
        return rows
    if lo == hi:
        path = rows.get(lo, ['?'])[0]
        kind = 'timeout' if status == 'timeout' else 'crash'
        return {lo: [path, kind, 'exit %s' % status]}
    mid = (lo + hi) // 2
    rows = chunk(args, lo, mid)
    rows.update(chunk(args, mid + 1, hi))
    return rows


def area(path, depth):
    parts = path.split('/test/', 1)[-1].split('/')
    return '/'.join(parts[:min(depth, len(parts) - 1)])


def table(rows, depth):
    t = collections.defaultdict(collections.Counter)
    for path, status, _ in rows.values():
        t[area(path, depth)][status] += 1
    return t


def run(args):
    _, text = execute(args, 1 << 30, 1 << 30, 120)  # an empty range reports the totals
    m = RESULT.search(text)
    if not m:
        sys.exit('runner did not report totals:\n' + text[-2000:])
    counts = [int(x) for x in re.findall(r'(\d+) (?:excluded|skipped)', m.group(3))]
    total = counts[-1]
    spans = [(lo, min(lo + args.chunk, total) - 1) for lo in range(0, total, args.chunk)]
    rows, done = {}, 0
    with ThreadPoolExecutor(args.jobs) as pool:
        for part in pool.map(lambda s: chunk(args, *s), spans):
            rows.update(part)
            done += 1
            if done % 20 == 0:
                print('%d/%d chunks' % (done, len(spans)), file=sys.stderr, flush=True)
    tally = collections.Counter(r[1] for r in rows.values())
    json.dump({'total': total, 'tally': tally, 'tests': {r[0]: r[1:] for r in rows.values()}},
              open(args.output, 'w'), indent=0, sort_keys=True)
    show(rows, args.depth)
    print('TOTAL', dict(tally))


def show(rows, depth):
    t = table(rows, depth)
    print('%-52s %6s %6s %6s %5s %5s' % ('area', 'pass', 'fail', 'skip', 'crash', 'hang'))
    for name in sorted(t):
        c = t[name]
        print('%-52s %6d %6d %6d %5d %5d' % (name, c['pass'], c['fail'], c['skip'], c['crash'], c['timeout']))


def diff(a, b):
    x, y = (json.load(open(p))['tests'] for p in (a, b))
    moves = collections.Counter()
    for path in sorted(set(x) | set(y)):
        before, after = x.get(path, ['absent'])[0], y.get(path, ['absent'])[0]
        if before != after:
            moves[(before, after)] += 1
            if before == 'pass':
                print('REGRESSED %s: %s %s' % (path, after, y[path][1]))
    for (before, after), n in sorted(moves.items()):
        print('%s -> %s: %d' % (before, after, n))
    return 1 if any(k[0] == 'pass' for k in moves) else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('runner', nargs='?')
    ap.add_argument('-c', '--config', default='test262.conf')
    ap.add_argument('-C', '--cwd', default='.')
    ap.add_argument('-o', '--output', default='test262-results.json')
    ap.add_argument('-j', '--jobs', type=int, default=os.cpu_count() or 1)
    ap.add_argument('--chunk', type=int, default=256)
    ap.add_argument('--timeout', type=float, default=20.0, help='seconds allowed for one test')
    ap.add_argument('--depth', type=int, default=2)
    ap.add_argument('--memory', type=int, default=4096, help='address space limit per runner, MiB')
    ap.add_argument('--diff', nargs=2, metavar=('BEFORE', 'AFTER'))
    args = ap.parse_args()
    if args.diff:
        sys.exit(diff(*args.diff))
    if not args.runner:
        ap.error('runner is required')
    args.runner = os.path.abspath(args.runner)
    run(args)


if __name__ == '__main__':
    main()

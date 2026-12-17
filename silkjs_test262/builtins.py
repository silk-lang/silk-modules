#!/usr/bin/env python3
"""Runs Test262 built-ins and intl402 one directory at a time.

The feature list and exclusions come from the pinned QuickJS test262.conf,
the configuration the original SilkJS engine passes in full. The output is
one line per directory with failed and executed counts, then a total.

  python3 builtins.py RUNNER --test262 CHECKOUT --quickjs CHECKOUT [--only NAME ...]
"""
import argparse
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def configuration(quickjs, test262, target):
    lines = []
    for line in (quickjs / 'test262.conf').read_text().splitlines():
        if line.startswith('[tests]'):
            break
        if line.startswith(('errorfile=', 'reportfile=', 'excludefile=', 'testdir=')):
            continue
        if line.startswith('harnessdir='):
            line = 'harnessdir=' + str(test262 / 'harness')
        elif line.startswith('test262/'):
            line = str(test262 / line[len('test262/'):])
        lines.append(line)
    target.write_text('\n'.join(lines) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('runner', type=Path)
    parser.add_argument('--test262', type=Path, required=True)
    parser.add_argument('--quickjs', type=Path, required=True)
    parser.add_argument('--only', nargs='*', default=[], help='directory names such as Map or intl402/Locale')
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--timeout', type=int, default=900)
    parser.add_argument('--failures', type=Path, help='write every failing line to this file')
    args = parser.parse_args()
    test262 = args.test262.resolve()
    failed = executed = 0
    log = []
    with tempfile.TemporaryDirectory() as work:
        conf = Path(work) / 'builtins.conf'
        configuration(args.quickjs.resolve(), test262, conf)
        for group in ('built-ins', 'intl402'):
            for directory in sorted(p for p in (test262 / 'test' / group).iterdir() if p.is_dir()):
                name = directory.name if group == 'built-ins' else group + '/' + directory.name
                if args.only and name not in args.only:
                    continue
                command = [str(args.runner), '-c', str(conf), '-q', '-T', str(args.jobs), '-n', '-v', '-d', str(directory)]
                try:
                    done = subprocess.run(command, capture_output=True, text=True, errors='replace',
                                          timeout=args.timeout)
                    output = done.stdout + done.stderr
                except subprocess.TimeoutExpired:
                    print(f'{name}: timed out')
                    failed += 1
                    continue
                match = re.search(r'^Result: (\d+)/(\d+) errors?', output, re.M)
                if not match:
                    print(f'{name}: no result')
                    failed += 1
                    continue
                failed += int(match.group(1))
                executed += int(match.group(2))
                print(f'{name}: {match.group(1)}/{match.group(2)}')
                log += [line for line in output.splitlines() if line.startswith(str(test262))]
    print(f'total: {failed}/{executed}')
    if args.failures:
        args.failures.write_text('\n'.join(log) + '\n')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())

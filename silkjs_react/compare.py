#!/usr/bin/env python3
"""Compare original Silk and Silk React drivers with interleaved process timings."""
import argparse
import hashlib
from pathlib import Path
import resource
import statistics
import subprocess
import time

SHA256 = '36de4f7d0106df2be861dc59c04fef3b909d3284feb1fa0818256f210949dc93'


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def measure(driver, mode, bundle, messages, ticks):
    args = [driver.resolve(), mode, bundle, str(messages)]
    if ticks:
        args.append(str(ticks))
    before = cpu()
    start = time.monotonic_ns()
    lines = subprocess.check_output(args, text=True)
    wall = (time.monotonic_ns()-start)/1e6
    elapsed = (cpu()-before)*1e3
    fields = dict(line.split() for line in lines.splitlines())
    if int(fields['nodes']) != messages*54+1 or ticks and int(fields['stream_ticks']) != ticks:
        raise ValueError(f'Bad workload counts from {driver}')
    rss = max(int(v) for key,v in fields.items() if key.endswith('_resident_bytes'))
    result = {'process cpu ms':elapsed, 'process wall ms':wall, 'peak sampled MiB':rss/2**20}
    if ticks:
        result['update wall us'] = int(fields['stream_ns'])/ticks/1e3
    else:
        result['cold mount wall ms'] = sum(int(fields.get(k+'_ns',0)) for k in ('realm','compile','evaluate','mount'))/1e6
    return result


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('bundle', type=Path)
parser.add_argument('drivers', type=Path, nargs='+')
parser.add_argument('--runs', type=int, default=3)
args = parser.parse_args()
if args.runs < 1:
    parser.error('runs must be positive')
if hashlib.sha256(args.bundle.read_bytes()).hexdigest() != SHA256:
    raise ValueError('Expected the trusted f87d615 production bundle')
for mode, size, count in [('mount',1000,0),('stream',200,200)]:
    rows = {exe:[] for exe in args.drivers}
    for i in range(args.runs):
        offset = i%len(args.drivers)
        for driver in args.drivers[offset:]+args.drivers[:offset]:
            row = measure(driver,mode,args.bundle,size,count)
            rows[driver].append(row)
            print(mode, i+1, driver.name, {k:round(v,2) for k,v in row.items()}, flush=True)
    for driver,samples in rows.items():
        median = {k:round(statistics.median(r[k] for r in samples),2) for k in samples[0]}
        print(mode, 'median', driver.name, median, flush=True)

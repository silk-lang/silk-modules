#!/usr/bin/env python3
"""Compare React workload counters across the Silk driver and the Node reference."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

SHA256 = '36de4f7d0106df2be861dc59c04fef3b909d3284feb1fa0818256f210949dc93'
REFERENCE = """
const fs=require('node:fs'),vm=require('node:vm');
vm.runInThisContext(fs.readFileSync(process.argv[1],'utf8'));
const nodes=reactBench.mount(Number(process.argv[2]));
const ticks=Number(process.argv[3]);
if (ticks) {
  for (let i=0;i<20;i++) reactBench.tick(' warm');
  for (let i=0;i<ticks;i++) reactBench.tick(' word');
}
console.log(JSON.stringify({nodes,...reactBench.counts}));
reactBench.unmount();
"""
args = argparse.ArgumentParser(description=__doc__)
args.add_argument('bundle', type=Path)
args.add_argument('--driver', default='./.silk-cache/out/silkjs-react-bench')
args.add_argument('--full', action='store_true')
options = args.parse_args()
if hashlib.sha256(options.bundle.read_bytes()).hexdigest() != SHA256:
    raise ValueError('Expected the trusted f87d615 production bundle')
for messages, ticks in ([(1000,0),(200,200),(50,500)] if options.full else [(2,0),(5,65)]):
    expected = json.loads(subprocess.check_output(
        ['node', '-e', REFERENCE, options.bundle, str(messages), str(ticks)]))
    mode = 'stream' if ticks else 'mount'
    output = subprocess.check_output(
        [options.driver, mode, options.bundle, str(messages), str(ticks)], text=True)
    stats = {k:int(v) for k,v in (line.split() for line in output.splitlines())}
    actual = {k:stats[k] for k in expected}
    assert expected == actual, (expected,actual)
    assert stats['retained_objects'] < stats['mount_objects']
    assert stats['unmounted_objects'] < stats['retained_objects']
    if ticks:
        assert stats['stream_ticks'] == ticks
        assert stats['stream_objects'] == stats['warm_objects']
        assert stats['stream_frames'] == stats['warm_frames']
        assert stats['stream_full_collections'] == ticks//32
    print(mode, messages, ticks, actual, 'matched Node and passed collection checks')

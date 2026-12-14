"""Measure the same upstream WebAssembly fixtures on two native binaries."""
import argparse
import json
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("upstream", type=Path, help="modules/silkjs/modules/runtime/tests")
parser.add_argument("before", type=Path)
parser.add_argument("after", type=Path)
args = parser.parse_args()
program = """
const time = () => {
  const t = process.cpuUsage();
  return (t.user + t.system) / 1000;
};
const W = WebAssembly;
const a = F.binary({
  types: [F.signature([F.I32],[F.I32])],
  functions: [{type:0,body:[0x20,0]}],
  exports: [F.exported('run',0,0)]
});
const run = new W.Instance(new W.Module(a)).exports.run;
const call = new W.Instance(new W.Module(F.echo()), {host:{call:x=>x+1}}).exports.run;
const memory = new W.Memory({initial:1});
let checksum = 0;
function bench(f,n) {
  const before = time();
  for(let i=0;i<n;++i) checksum += f(i);
  return time()-before;
}
let rows = [];
for(let j=0;j<4;j++) rows.push([
  bench(run,10000),
  bench(call,10000),
  bench(i=>memory.buffer.byteLength,60000),
  bench(i=>W.validate(a),3000)
]);
console.log(JSON.stringify([checksum, rows]));
"""
fixtures = (args.upstream / 'wasm-fixtures.cjs').resolve(strict=True)
samples = [[], []]
binaries = [args.before.resolve(strict=True), args.after.resolve(strict=True)]
with TemporaryDirectory() as work:
    guest = Path(work) / 'probe.cjs'
    guest.write_text(f"const F = require({json.dumps(str(fixtures))});\n" + program)
    for i in range(10):
        for slot in [i % 2, 1 - i % 2]:
            result = subprocess.check_output([binaries[slot], guest], timeout=30)
            checksum, rows = json.loads(result)
            if checksum != 16128652000:
                raise SystemExit(f"Unexpected result from {binaries[slot]}: {checksum}")
            samples[slot].extend(rows[1:])
print("binary export import buffer validate (median CPU ms)")
for binary, rows in zip(binaries, samples):
    print(binary, *(round(median(series), 2) for series in zip(*rows)))

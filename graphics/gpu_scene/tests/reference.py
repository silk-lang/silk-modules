"""Generate compressed CPU reference frames and packed scenes using the original Silk.

Only the test driver changes. The upstream CPU rasterizer, filter routines,
fixture builders, and scene recorder remain the original Silk implementations.
"""
from pathlib import Path
import os
import re
import shutil
import subprocess
import sys
import tomllib
import zlib

root = Path(__file__).resolve().parent
modules = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root.parents[3] / 'modules'
version = tomllib.loads((modules / 'silk.toml').read_text())['workspace']['silk-version']
src = modules / 'lib/graphics/modules/gpu_scene'
tmp = root / '.silk-cache/reference'
(tmp / 'src').mkdir(parents=True, exist_ok=True)
(tmp / 'silk.toml').write_text(f'''[package]
name = "graphics-scene-reference"
version = "0.1.0"
silk-version = "{version}"
[dependencies]
vector = {{ path = "{src.parent / 'vector'}", package = "graphics-vector" }}
''')
shutil.copyfile(src / 'src/scene.silk', tmp / 'src/scene.silk')
test = (src / 'tests/src/main.silk').read_text()
body = 'import silk.geometry.vector { Vector2 }\n'
body += test[test.index('import silk.io.writer_native'):test.index('fn extent(')]
body = body.replace('import gpu_scene.scene', 'import scene')
body = body.replace("import silk.io.writer_native { StderrWriter }\n","").replace("import silk.collections.list { List }\n","")
body = re.sub(r'import gpu_scene\..*\n', '', body)
body += test[test.index('effect fn filterSource'):test.index('effect fn readImage')]
body += '''
unsafe extern "C" fn putchar(c: i32) -> i32
fn dump(data: &[u8]) -> () {
  let n = usize.toU32(data.length)
  let mut j: u32 = 0
  while j < 32 {
    unsafe { drop putchar(u8.toI32(u32.toU8(u32.shiftRight(n, j) & 255))) }
    j = j + 8
  }
  let mut i: usize = 0
  while i < data.length {
    unsafe { drop putchar(u8.toI32(data[i])) }
    i = i + 1
  }
}
fn record(c: &Canvas) -> () {
  dump(c.scene.runs())
  dump(c.scene.alphas())
  dump(c.scene.paints())
  dump(c.scene.ramps())
  dump(c.scene.commands())
  dump(c.cpu.data())
}
effect fn reference() -> i32 ! OutOfMemoryError | GeometryError ? &mut Allocator {
'''
for name in ['solids','gradients','radialLimits','layers','images','projectiveImages','projectiveGradients']:
    body += f'  let {name}Canvas = run {name}()\n  record(&{name}Canvas)\n'
filters = test[test.index('  let a = run filterSource'):test.index('  return ok\n}',test.index('effect fn filters('))]
filters = re.sub(r'  let gpuA = .*?  let mut out =', '  dump(a.data())\n  dump(b.data())\n  let mut out =', filters, flags=re.S)
filters = re.sub(r'  let mut ok = .*?\n','', filters)
filters = re.sub(r'(?m)^([ ]*)(?:let mut )?encoder = run gpu\.createCommandEncoder.*?&& ok',r'\1dump(out.data())',filters,flags=re.S)
body += filters + '''
  return 0
}
effect fn program() -> i32 ! OutOfMemoryError | GeometryError {
  let mut allocator = Allocator.systemAllocatorProvider()
  return run reference() |> Effect.provideMut<Allocator>(&mut allocator)
}
effect fn failed<E>(error: E) -> i32 {
  drop error
  return 2
}
pub fn main() -> i32 {
  return run Effect.catchAll(program(), failed)
}
'''
(tmp / 'src/main.silk').write_text(body)
subprocess.run([os.environ.get('ORIGINAL_SILK', os.path.expanduser('~/.silk-original/bin/silk')), 'build', '--release'], cwd=tmp, check=True)
exe = next((tmp / 'build').glob('*/release/graphics-scene-reference'))
data = subprocess.check_output([exe], cwd=tmp)
(root / 'reference.zlib').write_bytes(zlib.compress(data, 9))
print(len(data), 'uncompressed bytes')

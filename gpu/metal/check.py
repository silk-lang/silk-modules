"""Check gpu-metal layout, method inventory, native examples and gfx_metal_escape."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
ESCAPE = ROOT.parents[1] / 'gfx' / 'metal_escape'
SILK = shutil.which(os.environ.get('SILK', 'silk')) or 'silk'
MODULES = 'core device encoder library pipeline raytracing resources types'.split()


def run(*cmd, cwd=None):
    subprocess.run(cmd, check=True, cwd=cwd)


def inventory(source):
    methods = set()
    symbols = set()
    for module in MODULES:
        text = (ROOT / (module+'.silk')).read_text()
        symbols.update(re.findall(r'extern fn (metal_\w+)\(', text))
        names = set(re.findall(r'^pub (?:struct|const|unsafe fn) (\w+)', text, re.M))
        for cls, body in re.findall(r'^impl (\w+) \{(.*?)^\}', text, re.M | re.S):
            for name in re.findall(r'pub (?:unsafe )?fn (\w+)', body):
                names.add(cls + '.' + name)
        expected = json.loads((source / 'api' / (module+'.json')).read_text())
        for item in expected:
            name = item['silk'].split('.',1)[1]
            if name.endswith('.default'):
                name += 'Value'
            assert name in names, (module, name)
            if '.' in name or module != 'types':
                methods.add(item['rust'].replace('Ref.', '.'))
    bridge = '\n'.join(path.read_text() for path in (ROOT / 'native').glob('*.m'))
    missing = symbols - set(re.findall(r'\b(metal_\w+)\s*\(',bridge))
    assert not missing, sorted(missing)
    required = {item['rust'] for item in json.loads((source / 'api/upstream.json').read_text())['methods']}
    assert len(required) == 1216 and not required - methods, required - methods
    print(f'Checked {len(required)} upstream methods and {len(symbols)} bridge symbols')


def layout(work):
    header = (ROOT / 'native/types.h').read_text()
    fields = re.findall(r'offsetof\([^)]+\) == (\d+), "(\w+)\.(\w+) offset"',header)
    code = ['import types']
    for value, name, what in re.findall(r'== (\d+), "(\w+) (size|alignment)"',header):
        op = 'sizeOf' if what == 'size' else 'alignOf'
        code.append(f'static assert(Type.{op}<types.{name}>() == {value})')
    code += ['fn main() -> i32 {','  unsafe {']
    for cls in sorted(set(name for _, name, _ in fields)):
        code.append(f'    var x{cls}: types.{cls} = {{}}')
    for i, (offset, name, field) in enumerate(fields):
        code.append(f'    if (@cast<usize>(@cast<*const u8>(&x{name}.{field})) - @cast<usize>(@cast<*const u8>(&x{name})) != {offset}) return {i+1}')
    code += ['  }','  return 0', '}']
    (work / 'layout.silk').write_text('\n'.join(code)+'\n')
    assert len(set(name for _, name, _ in fields)) == 21
    for backend in ('direct','llvm'):
        run(SILK,'--backend='+backend,'-O2','-o','layout','layout.silk',cwd=work)
        run('./layout',cwd=work)
        flags = ('--backend='+backend,'--no-cache','-O2','-c')
        run(SILK,*flags,'-o','probe-'+backend+'.o','probe.silk',cwd=work)
        if backend == 'direct':
            run(SILK,*flags,'-o','probe-types.o','types.silk',cwd=work)
            files = ['probe-direct.o','probe-types.o']
        else:
            files = sorted((work / 'probe-llvm.o.units').glob('*.o'))
        run('cc','-o','probe',ROOT/'probe.c',*files,cwd=work)
        run('./probe',cwd=work)
    print(f'Checked 21 record sizes, alignments and {len(fields)} field offsets on both backends')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, help='optional upstream gpu-metal directory for inventory')
    parser.add_argument('--hardware', action='store_true', help='compile the bridge and run examples on macOS 14+')
    args = parser.parse_args()
    if args.source:
        inventory(args.source)
    if args.hardware and platform.system() != 'Darwin':
        parser.error('hardware checks require macOS')
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        for file in ROOT.glob('*.silk'):
            shutil.copyfile(file,work / ('metal.silk' if file.name == 'lib.silk' else file.name))
        for file in ('main.silk','lib.silk'):
            shutil.copyfile(ESCAPE / file,work / file)
        layout(work)
        if platform.system() != 'Darwin':
            # Exercise the actual relative package dependency in a new checkout.
            for src in (ROOT,ESCAPE):
                dest = work / src.relative_to(ROOT.parents[1])
                dest.mkdir(parents=True)
                for file in [src/'silk.toml',*src.glob('*.silk')]:
                    shutil.copy(file,dest)
            for backend in ('direct','llvm'):
                run(SILK,'run','--backend='+backend,cwd=work/'gfx/metal_escape')
        if args.hardware:
            run('xcrun','clang','-c','-fno-objc-arc','-fblocks','-O2','-Wall','-Wextra',
                '-Wno-deprecated-declarations','-mmacosx-version-min=14.0',*sorted((ROOT/'native').glob('*.m')),cwd=work)
            run('xcrun','ar','rcs','libgpu_metal.a',*(p.stem + '.o' for p in sorted((ROOT/'native').glob('*.m'))),cwd=work)
        for name in ('metal','compute','headless_render','main'):
            for arch in ('aarch64','x86_64'):
                run(SILK,'--backend=llvm','--target',arch+'-apple-darwin','-O2','-c','-o',
                    name+'-'+arch+'.o',name+'.silk',cwd=work)
            if args.hardware and name != 'metal':
                run(SILK,'--backend=llvm','--no-cache','-O2','-c','-o',name+'-host.o',name+'.silk',cwd=work)
                units = sorted((work / (name+'-host.o.units')).glob('*.o'))
                run('xcrun','clang','-o',name,*units,'libgpu_metal.a','-framework','Foundation',
                    '-framework','Metal','-framework','MetalPerformanceShaders','-framework','QuartzCore',cwd=work)
                run('./'+name,cwd=work)
            elif not args.hardware:
                run(SILK,'--backend=direct','--cfg','metalProbe','-O2','-c','-o',name+'-direct.o',name+'.silk',cwd=work)
        print('Compiled gpu-metal, compute, headless render and gfx_metal_escape for arm64 and x86_64 macOS')
        if not args.hardware:
            print('Metal SDK, linker and hardware checks skipped. Use --hardware on macOS.')


if __name__ == '__main__':
    main()

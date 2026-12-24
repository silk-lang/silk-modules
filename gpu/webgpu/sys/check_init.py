"""Cross-check every generated Silk init field against Dawn's C initializers."""
import os
from pathlib import Path
import re
import subprocess
import tempfile

package = Path(__file__).resolve().parent
build = package.parents[2] / "build"
include = build / "gpu/dawn/include"
header = (include / "dawn/webgpu.h").read_text()
macros = {name: macro for macro, name in re.findall(
    r"#define (\w+_INIT) _wgpu_MAKE_INIT_STRUCT\((\w+),", header)}
macros["WGPUChainedStruct"] = "{0}"
records = {name: re.findall(r"  pub (\w+): (.*),", body)
           for name, body in re.findall(r"pub struct (WGPU\w+) \{\n(.*?)\n\}",
                                        (package / "lib.silk").read_text(), re.S)}
assert len(records) == 92


def leaves(name, path=""):
    for member, typ in records[name]:
        if typ in records:
            yield from leaves(typ, path + "." + member)
        else:
            yield (path + "." + member, typ)


def run(directory):
    source = ['#include <webgpu/webgpu.h>', '#include <stdio.h>', '#include <math.h>',
              'int main(void) {']
    for name in records:
        source.append(f'  {{ {name} item = {macros[name]};')
        for path, typ in leaves(name):
            expr = 'item' + path.replace('.kind', '.type').replace('.shaderModule', '.module')
            if typ in ('f32', 'f64'):
                source.append(f'    printf("%.17g\\n", (double){expr});')
            elif typ.startswith('*'):
                source.append(f'    printf("%d\\n", {expr} != NULL);')
            else:
                source.append(f'    printf("%llu\\n", (unsigned long long){expr});')
        source.append('  }')
    source.append('}')
    (directory / 'init.c').write_text('\n'.join(source))
    subprocess.run([os.environ.get('CC', 'cc'), '-std=c11', '-I', include, 'init.c', '-o', 'init'],
                   cwd=directory, check=True)
    values = iter(subprocess.check_output(['./init'], cwd=directory, text=True).splitlines())
    checks = ['import webgpu_sys as sys', 'import std.io', 'fn main() -> i32 {']
    for index, name in enumerate(records):
        checks.append(f'  var x{index} = sys.{name}.init()')
        for path, typ in leaves(name):
            value = next(values)
            expr = f'x{index}{path}'
            # Original Silk deliberately gives otherwise unspecified callback modes a
            # usable default. The native C macros leave this required enum zero.
            if path.endswith(".mode") and (name.endswith("CallbackInfo") or
                    name == "WGPUDeviceDescriptor" and path == ".deviceLostCallbackInfo.mode"):
                assert value == '0'
                value = 'sys.WGPUCallbackMode_WaitAnyOnly'
            elif typ.startswith('*'):
                assert value == '0'
                value = 'nullptr'
            elif typ in ('f32', 'f64'):
                if 'nan' in value.lower():
                    checks.append(f'  if ({expr} == {expr}) {{ io.println("{name}{path}")\n    return 1 }}')
                    continue
                value = str(float(value))
            elif typ in ('u64', 'usize'):
                value = f'({typ}){value}ULL'
            elif typ == 'u32':
                value += 'U'
            checks.append(f'  if ({expr} != {value}) {{ io.println("{name}{path}")\n    return 1 }}')
    checks.extend(['  return 0', '}'])
    (directory / 'main.silk').write_text('\n'.join(checks))
    (directory / 'silk.toml').write_text('[package]\nname="init_check"\nsource="."\n'
                                        f'[dependencies]\nwebgpu_sys={{path="{os.path.relpath(package,directory)}"}}\n')
    for backend in ('direct', 'llvm'):
        subprocess.run([os.environ.get("SILK", "silk"), "run", "--backend=" + backend, "-O3"],
                       cwd=directory, check=True)
        print(f'{backend} verified {len(records)} WebGPU initializers')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(dir=build) as temp:
        run(Path(temp))

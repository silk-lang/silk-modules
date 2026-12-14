"""Generate Vel native and Wasm declarations from the checked-in platform-window headers."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
TYPES = {'void':'void', 'int':'i32', 'double':'f64', 'size_t':'usize', 'int32_t':'i32',
         'int64_t':'i64', 'char':'u8', 'SilkWindowEvent':'RawEvent', 'SilkCanvasLayerState':'LayerState',
         **{f'uint{n}_t':f'u{n}' for n in (8,16,32,64)}}


def typename(text):
    base = text.replace('*','').replace('const ','').strip()
    return '*' * text.count('*') + ('const ' if 'const ' in text else '') + TYPES[base]


def parse(path):
    text = re.sub(r'//.*','',path.read_text())
    text = re.sub(r'\s+',' ',text)
    methods = {}
    for typ, fn, args in re.findall(r'((?:const )?\w+ [*]*)(silk_\w+)\(([^)]*)\);',text):
        fields = {}
        if args != 'void':
            for arg in args.split(','):
                ty, name = re.fullmatch(r'(.+?)(\w+)',arg.strip()).groups()
                fields[name] = typename(ty)
        methods[fn] = (typename(typ),fields)
    return methods


def decl(fn, typ, args):
    params = ', '.join(f'{name}: {ty}' for name, ty in args.items())
    return f'fn {fn}({params}) -> {typ}'


def main():
    portable = parse(ROOT/'native/bridge.h')
    apple = parse(ROOT/'native/macos/bridge.h')
    output = ['// Generated from native/bridge.h and native/macos/bridge.h by generate.py.',
              'pub struct RawEvent {',
              '  pub kind: u32, pub window: u32, pub code: u32, pub named: u32,',
              '  pub modifiers: u32, pub flags: u32, pub count: u32, pub phase: u32,',
              '  pub x: f64, pub y: f64, pub dx: f64, pub dy: f64, pub value: f64,',
              '  pub start: u64, pub end: u64,', '}', 'static assert(sizeof(RawEvent) == 88);',
              'pub struct LayerState {',
              '  pub x: f64, pub y: f64, pub width: f64, pub height: f64,',
              '  pub clipX: f64, pub clipY: f64, pub clipWidth: f64, pub clipHeight: f64,',
              '  pub cornerRadius: f64, pub opacity: f64, pub scale: f64,',
              '  pub opaque: u32, pub hidden: u32, pub masks: u32,', '}',
              'static if (Target.os == TargetOs.Darwin) {', '  static assert(sizeof(LayerState) == 104);']
    for name, sig in apple.items():
        output.append('  pub extern '+decl(name,*sig)+';')
    output.append('} else {')
    for name, sig in portable.items():
        output.append('  pub extern '+decl(name,*sig)+';')
    output.append('}')
    (ROOT/'raw.vel').write_text('\n'.join(output)+'\n')
    (ROOT/'imports.txt').write_text('\n'.join(portable)+'\n')
    # Keep one shared caller for APIs with identical signatures.
    aliases = {'open': 'open_window', 'close': 'close_window'}
    for portable_name, (ret, args) in portable.items():
        name = portable_name.removeprefix('silk_window_')
        mac_name = 'silk_macos_' + aliases.get(name, name)
        native = apple.get(mac_name)
        if not native or (ret, list(args.values())) != (native[0], list(native[1].values())):
            continue
        call = '(' + ', '.join(args) + ');'
        keyword = '' if ret == 'void' else 'return '
        output.extend(['', 'pub unsafe ' + decl(name,ret,args) + ' {',
                       '  static if (Target.os == TargetOs.Darwin) { ' + keyword + mac_name + call + ' }',
                       '  else { ' + keyword + portable_name + call + ' }', '}'])
    (ROOT/'raw.vel').write_text('\n'.join(output)+'\n')
    print(f'{len(portable)} platform and {len(apple)} AppKit declarations')


if __name__ == '__main__':
    main()

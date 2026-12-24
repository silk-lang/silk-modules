"""Copy the vendored polyfill to a build directory and drop its debug
assertions, which build message strings on every call."""
import pathlib, re, shutil, sys

source = pathlib.Path(sys.argv[1])
target = pathlib.Path(sys.argv[2])
if target.exists():
    shutil.rmtree(target)
shutil.copytree(source, target)
token = re.compile(r'(?<![\w$.])assert\(')
for path in target.glob('*.mjs'):
    text = path.read_text()
    out, at = [], 0
    for m in token.finditer(text):
        if m.start() < at or text[max(0, m.start() - 9):m.start()] == 'function ':
            continue
        depth, i, quote = 1, m.end(), None
        while depth:
            c = text[i]
            if quote:
                if c == '\\':
                    i += 1
                elif c == quote:
                    quote = None
            elif c in '\'"`':
                quote = c
            elif c == '(':
                depth += 1
            elif c == ')':
                depth -= 1
            i += 1
        out.append(text[at:m.start()])
        out.append('0')
        at = i
    out.append(text[at:])
    path.write_text(''.join(out))

"""Put the WGSL files into Silk strings, so programs need no files at run time."""
from pathlib import Path
import argparse
import json

base = Path(__file__).resolve().parent
target = base / 'shaders.silk'

def declaration(name, files):
    text = ''.join((base / 'shaders' / (f + '.wgsl')).read_text() for f in files)
    return 'pub const ' + name + ': str =\n' + '\n'.join('  ' + json.dumps(line) for line in text.splitlines(True)) + '\n'

source = ('// Made by embed.py from shaders/. Do not edit.\n' +
    declaration('ENVIRONMENT', ['common', 'sky', 'env']) +
    declaration('MESH', ['common', 'mesh']) +
    declaration('PIECES', ['pieces']) +
    declaration('LIGHT', ['field', 'around', 'air', 'light', 'cloth', 'thin', 'fog']) +
    declaration('SCREEN', ['common', 'sky', 'screen']) +
    declaration('LINES', ['common', 'lines']) +
    declaration('OVERLAY', ['common', 'overlay']) +
    declaration('PARTICLES', ['common', 'field', 'air', 'particles']) +
    declaration('TRACE', ['common', 'field', 'around', 'rays', 'bounce']) +
    declaration('SETTLE', ['common', 'field', 'settle']) +
    declaration('DENSE', ['common', 'dense']) +
    declaration('PYRAMID', ['pyramid']))

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true', help='fail when shaders.silk is out of date')
if parser.parse_args().check:
    if not target.is_file() or target.read_text() != source:
        raise SystemExit('gfx3d/shaders.silk is out of date. Run python3 gfx3d/embed.py.')
else:
    target.write_text(source)

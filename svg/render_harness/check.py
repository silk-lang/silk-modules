"""Compile the native SVG harness and check its CLI, resources and actual PNGs."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
from compare import ROOT, pixels

RED = bytes.fromhex("ff0000ff")
BLUE = bytes.fromhex("0000ffff")
CLEAR = bytes(4)


def check(runner):
    def launch(*args, expected=0):
        proc = subprocess.run([runner, *args], capture_output=True, timeout=30)
        assert proc.returncode == expected, (args, proc.returncode, proc.stderr)
        return proc.stdout

    assert b"usage:" in launch("--help")
    assert b"svg-render-test-harness" in launch("--version")
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp) / 'local'
        base.mkdir()
        source = base / 'scene.svg'
        output = base / 'out.png'

        def render(body, *args, size='width="2" height="1"'):
            source.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" {size}>{body}</svg>')
            output.unlink(missing_ok=True)
            launch(source, '-o', output, *args)
            return pixels(output.read_bytes())

        full = '<rect width="100%" height="100%" fill="red"/>'
        split = full + '<rect x="1" width="1" height="1" fill="blue"/>'
        assert render(split) == (2, 1, RED + BLUE)
        assert render(full, '--width', '4', '--zoom', '1.5') == (6, 3, RED * 18)
        assert render(full, '--viewport-width', '5', '--viewport-height', '3',
                      size='width="100%" height="100%"') == (5, 3, RED * 15)
        assert render(split + '<view id="detail" viewBox="1 0 1 1" preserveAspectRatio="none"/>',
                      '--fragment', '#detail') == (2, 1, BLUE * 2)
        assert render(split, '--fragment', 'svgView(viewBox(1%200%201%201);preserveAspectRatio(none))') == (2, 1, BLUE * 2)
        targeted = '<style>rect:target{fill:blue}</style>' + full.replace('<rect', '<rect id="paint"')
        assert render(targeted, '--fragment', '#paint') == (2, 1, BLUE * 2)
        choices = '<switch>' + full.replace('<rect', '<rect systemLanguage="it-IT"') + split.replace('red', 'blue') + '</switch>'
        assert render(choices, '--language', 'it') == (2, 1, RED * 2)
        assert render(choices, '--language', 'en') == (2, 1, BLUE * 2)
        moving = '<rect width="1" height="1" fill="red"><animate attributeName="x" values="0;2" dur="2s"/></rect>'
        assert render(moving) == (2, 1, RED + CLEAR)
        assert render(moving, '--time', '1s') == (2, 1, CLEAR + RED)

        render(full)
        (base / 'asset file.png').write_bytes(output.read_bytes())
        (base.parent / 'outside.png').write_bytes(output.read_bytes())
        (base / 'escape.png').symlink_to(base.parent / 'outside.png')
        image = '<image width="2" height="1" href="asset%20file.png"/>'
        assert render(image) == (2, 1, RED * 2)
        assert render(image, '--mode', 'secure-static') == (2, 1, CLEAR * 2)
        assert render(image.replace('asset%20file', 'escape')) == (2, 1, CLEAR * 2)
        outside = image.replace('asset%20file', '../outside')
        assert render(outside) == (2, 1, CLEAR * 2)
        assert render(outside, '--resources-dir', base.parent) == (2, 1, RED * 2)
        source.write_text('<svg><rect></svg>')
        existing = output.read_bytes()
        launch(source, '-o', output, expected=1)
        assert output.read_bytes() == existing
        output.unlink()
        launch(source, '-o', output, expected=1)
        assert not output.exists()
        launch(source, '-o', output, '--width', '0', expected=2)
        launch(source, '-o', output, '--time', '1s', '--mode', 'static', expected=2)
        assert not output.exists()
    print('SVG CLI sizing, fragments, languages, SMIL, resource confinement and errors passed')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', choices=['direct', 'llvm'], default='direct')
    parser.add_argument('--runner', type=Path, help='Use a prebuilt executable')
    args = parser.parse_args()
    runner = args.runner
    if runner is None:
        runner = ROOT / 'build' / f'svg-render-test-harness-{args.backend}'
        runner.parent.mkdir(exist_ok=True)
        subprocess.run([os.environ.get('SILK', 'silk'), '--root', '.', f'--backend={args.backend}',
                        '-O3', '-o', runner, 'svg/render_harness/main.silk'], cwd=ROOT, check=True)
    check(runner.resolve())


if __name__ == '__main__':
    main()

import argparse
import csv
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont


FONTS = Path(__file__).resolve().parents[2] / 'ui_bench_chat' / 'fonts'
MONO = ImageFont.truetype(FONTS / 'JetBrainsMono-Regular.ttf', 20)
VALUE = ImageFont.truetype(FONTS / 'JetBrainsMono-Regular.ttf', 39)
LABEL = ImageFont.truetype(FONTS / 'Inter-Bold.ttf', 18)
TITLE = ImageFont.truetype(FONTS / 'Inter-Regular.ttf', 47)
WHITE = '#fffaf0'
GOLD = '#ffbe73'
LEVELS = ('#3942b7', '#326bf2', '#19b5ff', '#21e1c6', '#b8ed53', '#ffbc3b', '#ff631f')


def ramp(start, end, seconds):
    phase = min(1, max(0, (seconds - start) / (end - start)))
    return phase * phase * (3 - 2 * phase)


def shade(size):
    strip = Image.new('RGBA', (1, size[1]))
    for line in range(size[1]):
        top = ramp(267, 0, line)
        bottom = ramp(size[1] - 276, size[1] - 50, line)
        strip.putpixel((0, line), (4, 9, 14, round(202 * top + 227 * bottom)))
    return strip.resize(size)


def legend(draw, mode):
    if mode == 1000:
        draw.text((68, 56), 'CLUSTER  ID', font=LABEL, fill=WHITE)
        draw.text((68, 91), 'One color per cluster', font=MONO, fill=WHITE)
        return
    if mode < 2500:
        draw.text((68, 56), 'TRIANGLE  ID', font=LABEL, fill=WHITE)
        draw.text((68, 91), 'One color per triangle', font=MONO, fill=WHITE)
        return
    draw.text((68, 56), 'GEOMETRY  LOD', font=LABEL, fill=WHITE)
    for index, color in enumerate(LEVELS):
        left = 68 + index * 38
        draw.rectangle((left, 94, left + 34, 101), fill=color)
    draw.text((68, 109), 'Coarse', font=MONO, fill=WHITE)
    draw.text((331, 109), 'Source', font=MONO, fill=WHITE, anchor='ra')


def metrics(draw, row, height, source_label=None, source=None):
    bottom = height - 148
    fraction = row['full'] / row['clusters'] if row['clusters'] else 0
    columns = [
        (508 if source_label else 68, 'SELECTED TRIANGLES', f"{row['triangles']:,}"),
        (1124 if source_label else 820, 'ACTIVE CLUSTERS', f"{row['clusters']:,}"),
        (1564, 'FULL-DETAIL CLUSTERS', f'{fraction:.1%}'),
    ]
    if source_label:
        columns.insert(0, (68, source_label, f'{source:,}'))
    for left, label, value in columns:
        draw.text((left, bottom), label, font=LABEL, fill=WHITE)
        draw.text((left, bottom + 28), value, font=VALUE, fill=GOLD)
    draw.line((1564, bottom + 88, 1852, bottom + 88), fill='#77736e', width=3)
    if fraction:
        draw.line((1564, bottom + 88, 1564 + round(fraction * 288), bottom + 88), fill=GOLD, width=3)


def compose(folder, row, gradient, overlay):
    with Image.open(folder / f"{row['frame']:05d}.png") as source:
        picture = source.convert('RGB')
    if picture.size != gradient.size:
        raise ValueError(f'Expected a {gradient.size} render')
    layer = overlay(row, gradient)
    if layer is not None:
        picture.paste(layer, mask=layer)
    return picture


def encode(folder, rows, output, size, count, overlay):
    if [row['frame'] for row in rows] != list(range(count)):
        raise ValueError(f'Expected all {count} frames and matching GPU readings')
    gradient = shade(size)
    command = [
        'ffmpeg', '-v', 'error', '-n', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
        '-s', f'{size[0]}x{size[1]}', '-r', '24', '-i', '-', '-c:v', 'libx264', '-crf', '15',
        '-preset', 'fast', '-vf', 'scale=out_color_matrix=bt709', '-pix_fmt', 'yuv420p',
        '-colorspace', 'bt709', '-movflags', '+faststart', str(output),
    ]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for row in rows:
            encoder.stdin.write(compose(folder, row, gradient, overlay).tobytes())
    if encoder.returncode:
        raise SystemExit(encoder.returncode)


def main(description, size, count, overlay):
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument('frames', type=Path)
    parser.add_argument('telemetry', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with args.telemetry.open() as source:
        rows = [{key: int(value) for key, value in row.items()} for row in csv.DictReader(source)]
    encode(args.frames, rows, args.output, size, count, overlay)

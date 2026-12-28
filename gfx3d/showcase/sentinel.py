"""Composite Sentinel's frame-synchronous GPU telemetry and encode the 1080p film."""
from PIL import ImageDraw

from telemetry import GOLD, LABEL, MONO, TITLE, WHITE, legend, main, metrics, ramp


def overlay(row, gradient):
    seconds = row['frame'] / 24
    layer = gradient.copy()
    draw = ImageDraw.Draw(layer)
    opacity = ramp(0, 0.8, seconds) - ramp(2.1, 2.9, seconds)
    if seconds < 3:
        draw.text((960, 921), 'S E N T I N E L', font=TITLE, fill=WHITE, anchor='mm')
        draw.text((960, 982), 'SILK   /   GFX3D', font=MONO, fill=GOLD, anchor='mm')
    else:
        opacity = ramp(3, 4.3, seconds) - ramp(20.8, 22, seconds)
        split = row['split']
        draw.line((split, 0, split, layer.height), fill=(255, 249, 228, 170), width=2)
        legend(draw, row['mode'])
        draw.text((1852, 56), 'SHADED   /   42 MM', font=LABEL, fill=WHITE, anchor='ra')
        focus = f"Focus  {row['focus_cm'] / 100:.1f} m"
        draw.text((1852, 91), focus, font=MONO, fill=WHITE, anchor='ra')
        metrics(draw, row, layer.height, 'SOURCE TRIANGLES', row['source'])
    if opacity < 1:
        layer.putalpha(layer.getchannel('A').point(lambda value: value * opacity))
    return layer


if __name__ == '__main__':
    main(__doc__, (1920, 1080), 600, overlay)

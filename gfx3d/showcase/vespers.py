"""Encode Vespers with live camera selection counts during the GPU wipe."""
from PIL import ImageDraw

from telemetry import LABEL, WHITE, legend, main, metrics, ramp


def overlay(row, gradient):
    split = row['split']
    if not split:
        return None
    layer = gradient.copy()
    draw = ImageDraw.Draw(layer)
    draw.line((split, 0, split, layer.height), fill=(255, 249, 228, 170), width=2)
    legend(draw, row['mode'])
    draw.text((1852, 56), 'VESPERS   /   SILK GFX3D', font=LABEL, fill=WHITE, anchor='ra')
    metrics(draw, row, layer.height)
    opacity = ramp(0, 820, split)
    if opacity < 1:
        layer.putalpha(layer.getchannel('A').point(lambda value: value * opacity))
    return layer


if __name__ == '__main__':
    main(__doc__, (1920, 1080), 840, overlay)

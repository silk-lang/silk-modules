"""Encode Inversion, adding GPU readings only when the geometry wipe is visible."""
from PIL import ImageDraw

from telemetry import GOLD, LABEL, MONO, WHITE, legend, main, metrics, ramp


def overlay(row, gradient):
    split = row['split']
    if not split:
        return None
    layer = gradient.copy()
    draw = ImageDraw.Draw(layer)
    draw.line((split, 0, split, layer.height), fill=(255, 249, 228, 170), width=2)
    legend(draw, row['mode'])
    draw.text((1852, 56), 'INVERSION   /   SILK GFX3D', font=LABEL, fill=WHITE, anchor='ra')
    draw.text((1852, 91), 'Camera selection', font=MONO, fill=GOLD, anchor='ra')
    metrics(draw, row, layer.height, 'LIONS  /  SOURCE TRIANGLES', row['lion_triangles'])
    opacity = ramp(0, 820, split)
    if opacity < 1:
        layer.putalpha(layer.getchannel('A').point(lambda value: value * opacity))
    return layer


if __name__ == '__main__':
    main(__doc__, (1920, 960), 1008, overlay)

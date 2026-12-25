"""Prepare the supplied running-club badge without repainting its artwork.

Usage: python tools/prepare_badge.py C:/path/to/logo.png
The pale checkerboard is baked into this source. Fit its blue perimeter, then
retain the original white rim inside a clean antialiased circular alpha mask.
"""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def prepare(source: Path, destination: Path, preview: Path, size: int = 512):
    image = Image.open(source).convert('RGBA')
    rgb = np.asarray(image.convert('RGB'), dtype=float)
    height, width = rgb.shape[:2]
    blue = ((rgb[:, :, 2] > rgb[:, :, 0] * 1.4)
            & (rgb[:, :, 1] > rgb[:, :, 0] * 1.2)
            & (rgb[:, :, 2] > 80) & (rgb[:, :, 0] < 75))
    points = []
    stride = max(1, round(min(width, height) / 405))
    for y in range(round(height * .074), round(height * .94), stride):
        x = np.flatnonzero(blue[y])
        if len(x) > width * .014:
            points.extend([(x[0], y), (x[-1], y)])
    for x in range(round(width * .077), round(width * .93), stride):
        y = np.flatnonzero(blue[:, x])
        if len(y) > height * .014:
            points.extend([(x, y[0]), (x, y[-1])])
    points = np.asarray(points, dtype=float)
    approximate = np.array([width * .505, height * .507])
    points = points[np.linalg.norm(points - approximate, axis=1) > min(width, height) * .396]
    if len(points) < 100:
        raise ValueError('Unable to identify the supplied badge perimeter.')
    design = np.c_[2 * points[:, 0], 2 * points[:, 1], np.ones(len(points))]
    cx, cy, offset = np.linalg.lstsq(design, (points * points).sum(axis=1), rcond=None)[0]
    blue_radius = np.sqrt(offset + cx * cx + cy * cy)
    # The source has a ~49-pixel white outer rim beyond the blue ring. Stop
    # just inside its fine grey outline to remove every checkerboard pixel.
    radius = blue_radius + min(width, height) * (48.95 / 2021)
    yy, xx = np.indices((height, width))
    distance = np.hypot(xx - cx, yy - cy)
    pixels = np.asarray(image, dtype=np.uint8).copy()
    pixels[:, :, 3] = np.round(np.clip((radius + .65 - distance) / 1.3, 0, 1) * 255).astype('uint8')
    margin = 4
    bounds = (int(cx - radius - margin), int(cy - radius - margin),
              int(cx + radius + margin + 1), int(cy + radius + margin + 1))
    badge = Image.fromarray(pixels).crop(bounds)
    badge.thumbnail((size, size), Image.Resampling.LANCZOS)
    destination.parent.mkdir(parents=True, exist_ok=True)
    badge.save(destination, lossless=True, method=6)
    if preview:
        preview.parent.mkdir(parents=True, exist_ok=True)
        background = Image.new('RGBA', (1100, 1060), '#101630')
        alpha = Image.new('L', background.size)
        place = ((background.width - badge.width) // 2, (background.height - badge.height) // 2)
        alpha.paste(badge.getchannel('A'), place)
        glow = Image.new('RGBA', background.size, '#ffcb75')
        glow.putalpha(alpha.filter(ImageFilter.GaussianBlur(20)))
        background = Image.alpha_composite(background, glow)
        background.alpha_composite(badge, place)
        background.convert('RGB').save(preview, quality=94)
    print(f'{destination} {badge.width}x{badge.height}, alpha {badge.getchannel("A").getextrema()}')


if __name__ == '__main__':
    parser = ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, default=Path('public/winter/running-club-badge.webp'))
    parser.add_argument('--preview', type=Path, default=Path('.work/badge-preview.jpg'))
    args = parser.parse_args()
    prepare(args.source, args.output, args.preview)

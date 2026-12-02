# SPDX-License-Identifier: MIT
"""An app's bands, read from its icon: the colours along one row of the art,
in OKLCH (lightness, chroma, hue), every STEP pixels, skipping the paper.

    python3 -I sample_palette.py icon-art.png [ROW] [STEP]

Read the runs of one hue as one band, take their middle values, and write
them into bands.ts in the order the icon draws them. Needs Pillow and NumPy.
"""
import sys

import numpy as np
from PIL import Image


def oklch(rgb):
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    r, g, b = lin[..., 0], lin[..., 1], lin[..., 2]
    l = np.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m = np.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s = np.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return L, np.hypot(a, bb), np.degrees(np.arctan2(bb, a)) % 360


art = np.asarray(Image.open(sys.argv[1]).convert("RGB"), dtype=np.float64) / 255
row = int(sys.argv[2]) if len(sys.argv) > 2 else art.shape[0] * 3 // 4
step = int(sys.argv[3]) if len(sys.argv) > 3 else max(1, art.shape[1] // 50)
L, C, H = oklch(art[max(0, row - 30): row + 30].mean(axis=0))
for x in range(0, art.shape[1], step):
    if C[x] > 0.03:  # not the paper
        print(f"x {x:5}  l {L[x]:.2f}  c {C[x]:.3f}  h {H[x]:3.0f}")

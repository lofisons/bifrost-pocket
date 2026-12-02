# SPDX-License-Identifier: MIT
"""A lofisons app's icon: its art, cut to the shape of a macOS and iOS app
icon. (Bifrost's is the rainbow road of its icon-art.png.)

The shape is Apple's: a squircle (a superellipse, whose corners bend
continuously instead of meeting a quarter circle), not a rounded square. On
the 1024 grid the body is 824 wide with 100 of room round it and a soft
shadow under it, as macOS draws its own; the Windows icon and the web page's
tab use the same squircle filling their square, where a margin would only
waste the few pixels there are. Each size is cut from the art on its own.

An app is shown by two smaller marks besides this one: in the app, the corner
where the program is named says its name in lowercase, in the app's own
type; in writing about it (the README, the docs, a post) it is one emoji.

    python3 make_icon.py ART OUT [FAVICON] [--air=0.78]
      ART      a square picture, 1024 px or more (PNG, WebP, JPEG)
      OUT      where icon.png (1024), icon.icns and icon.ico are written
      FAVICON  where favicon.ico goes, if the app has a web page
      --air    for art drawn as a figure on paper (Valkyria's wing): the
               share of the square the figure keeps, the rest its paper,
               so it breathes inside the squircle instead of touching it.
               Art that fills its square (Bifrost's road) takes none.

Needs Pillow and NumPy.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

import sys

AIR = next((float(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--air=")), 1.0)
ARGS = [a for a in sys.argv[1:] if not a.startswith("--air=")]
ART = Path(ARGS[0]) if len(ARGS) > 0 else Path("icon-art.png")
HERE = Path(ARGS[1]) if len(ARGS) > 1 else Path(".")
FAVICON = Path(ARGS[2]) if len(ARGS) > 2 else None
ICO_SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)
FAVICON_SIZES = (16, 32, 48)
ICNS_SIZES = (16, 32, 64, 128, 256, 512, 1024)
# A superellipse of this power is the squircle macOS draws.
POWER = 5.0
SUPERSAMPLE = 4


def squircle(size):
    """The squircle's coverage, 0..255, filling a square of this size."""
    n = size * SUPERSAMPLE
    t = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(t, t)
    inside = (np.abs(x) ** POWER + np.abs(y) ** POWER) <= 1
    return Image.fromarray((inside * 255).astype(np.uint8), "L").resize((size, size), Image.LANCZOS)


def art(size):
    """The art at this size, a touch stronger when small so its lines still read."""
    img = Image.open(ART).convert("RGB")
    # The road meets the sky at the top: keep the whole square, it is drawn for one.
    if AIR < 1.0:
        # the figure smaller on its own paper, taken from the art's corner
        paper = Image.new("RGB", img.size, img.getpixel((4, 4)))
        inner = img.resize((round(img.width * AIR), round(img.height * AIR)), Image.LANCZOS)
        paper.paste(inner, ((img.width - inner.width) // 2, (img.height - inner.height) // 2))
        img = paper
    img = img.resize((size, size), Image.LANCZOS)
    if size <= 48:
        a = np.asarray(img, dtype=np.float64)
        grey = a.mean(axis=2, keepdims=True)
        a = np.clip(grey + (a - grey) * 1.25, 0, 255)
        img = Image.fromarray(a.round().astype(np.uint8), "RGB")
    return img


def body(size):
    """The squircle cut from the art, edge to edge: RGBA."""
    out = art(size).convert("RGBA")
    out.putalpha(squircle(size))
    return out


def mac(size=1024):
    """The icon on Apple's grid: the body at 824/1024, centred a little high, with its shadow."""
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = round(size * 824 / 1024)
    at = (size - inner) // 2
    if size >= 64:
        shade = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        mask = Image.new("L", (size, size), 0)
        mask.paste(squircle(inner), (at, at + round(size * 10 / 1024)))
        shade.putalpha(mask.point(lambda v: v * 0.3))
        canvas = Image.alpha_composite(canvas, shade.filter(ImageFilter.GaussianBlur(size * 10 / 1024)))
    piece = body(inner)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    layer.paste(piece, (at, at), piece)
    return Image.alpha_composite(canvas, layer)


def write():
    HERE.mkdir(parents=True, exist_ok=True)
    big = mac(1024)
    big.save(HERE / "icon.png")
    big.save(HERE / "icon.icns", sizes=[(s, s) for s in ICNS_SIZES])
    icos = [body(s) for s in ICO_SIZES]
    icos[-1].save(HERE / "icon.ico", sizes=[(s, s) for s in ICO_SIZES], append_images=icos[:-1])
    favs = [body(s) for s in FAVICON_SIZES]
    if FAVICON:
        favs[-1].save(FAVICON, sizes=[(s, s) for s in FAVICON_SIZES], append_images=favs[:-1])
    return HERE


if __name__ == "__main__":
    print(write())

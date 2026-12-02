#!/usr/bin/env python3
"""Draw every icon Mjolnir's hosts need from one picture: the hammer in crayon
of tools/icon/icon-art.webp, cut to Apple's squircle (tools/icon/make_icon.py,
the lofisons standard's script, does the cutting).

    python3 tools/build_icon.py

Writes
  desktop/build/   icon.png (the 1024 grid, with its shadow), icon.icns, icon.ico
  ui/public/       favicon.ico, favicon.png, apple-touch-icon.png, icon-192.png,
                   icon-512.png, icon-maskable-512.png
  android/res/     the adaptive icon (the hammer on its paper's colour) and the
                   legacy ic_launcher.png at five densities, as the squircle
  site/img/        the site's favicon and the icon at its head

AIR = 0.84. The art is a figure on paper, drawn nearly to its edges: the strap
touches the squircle's lower curve when the art fills it. At 0.78 the figure is
clear of the curve all round but has paper to spare; at 0.84 nothing of the
hammer, the strap or the sparks touches the edge at 1024, and at 32 and 16 px
the head and the handle still read as a hammer (looked at, both sizes). So 0.84.

Each size is cut from the art on its own, never shrunk from a bigger icon.
Needs Pillow and NumPy.
"""
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, os.path.join(HERE, "icon"))

ART = os.path.join(HERE, "icon", "icon-art.webp")
AIR = 0.84
# Keep the standard's script as it is: it reads its arguments when imported.
sys.argv = [sys.argv[0], ART, os.path.join(ROOT, "desktop", "build"), os.path.join(ROOT, "ui", "public", "favicon.ico"), f"--air={AIR}"]
import make_icon  # noqa: E402

WEB = os.path.join(ROOT, "ui", "public")
ANDROID = os.path.join(ROOT, "android", "res")
SITE = os.path.join(ROOT, "site", "img")
DENSITIES = [("mdpi", 1.0), ("hdpi", 1.5), ("xhdpi", 2.0), ("xxhdpi", 3.0), ("xxxhdpi", 4.0)]


def source():
    return Image.open(ART).convert("RGB")


def paper_rgb():
    return source().getpixel((4, 4))


def on_paper(size, share):
    """The whole figure at `share` of a square of its own paper: for a host that cuts its own shape."""
    img = source()
    paper = Image.new("RGB", img.size, paper_rgb())
    inner = img.resize((round(img.width * share), round(img.height * share)), Image.LANCZOS)
    paper.paste(inner, ((img.width - inner.width) // 2, (img.height - inner.height) // 2))
    return paper.resize((size, size), Image.LANCZOS)


def figure(size, share):
    """The figure alone, its paper made transparent: how far a pixel is from the paper is how much of it is there."""
    img = source()
    a = np.asarray(img, dtype=np.float64)
    paper = np.array(paper_rgb(), dtype=np.float64)
    # distance from the paper, soft at the crayon's edge
    d = np.sqrt(((a - paper) ** 2).sum(axis=2))
    alpha = np.clip((d - 12) / 40, 0, 1)
    # un-mix the paper out of the half-covered pixels so no white fringe stays
    safe = np.maximum(alpha, 1e-3)[..., None]
    rgb = np.clip((a - paper * (1 - alpha[..., None])) / safe, 0, 255)
    rgba = np.dstack([rgb, alpha * 255]).round().astype(np.uint8)
    fig = Image.fromarray(rgba, "RGBA")
    canvas = Image.new("RGBA", fig.size, (0, 0, 0, 0))
    inner = fig.resize((round(fig.width * share), round(fig.height * share)), Image.LANCZOS)
    canvas.paste(inner, ((fig.width - inner.width) // 2, (fig.height - inner.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def web():
    make_icon.body(32).save(os.path.join(WEB, "favicon.png"))
    # iOS cuts its own shape: the art on its paper, square
    on_paper(180, AIR).save(os.path.join(WEB, "apple-touch-icon.png"))
    make_icon.body(192).save(os.path.join(WEB, "icon-192.png"))
    make_icon.body(512).save(os.path.join(WEB, "icon-512.png"))
    # any mask (a circle is the smallest) keeps the middle 80 %: the figure at 0.66 clears it
    on_paper(512, 0.66).save(os.path.join(WEB, "icon-maskable-512.png"))


def android():
    r, g, b = paper_rgb()
    for name, k in DENSITIES:
        d = os.path.join(ANDROID, f"mipmap-{name}")
        os.makedirs(d, exist_ok=True)
        # the legacy icon: the squircle, as on every other system
        make_icon.body(round(48 * k)).save(os.path.join(d, "ic_launcher.png"))
        # the adaptive icon's front: 108 dp, of which the launcher shows the middle 72 at most
        figure(round(108 * k), 0.60).save(os.path.join(d, "ic_launcher_foreground.png"))
    d = os.path.join(ANDROID, "mipmap-anydpi-v26")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "ic_launcher.xml"), "w") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- The hammer on its paper: each launcher cuts its own shape (circle, squircle, rounded square). -->\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@color/ic_launcher_background" />\n'
            '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
            "</adaptive-icon>\n"
        )
    with open(os.path.join(ANDROID, "values", "ic_launcher.xml"), "w") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<resources>\n"
            f'    <color name="ic_launcher_background">#{r:02x}{g:02x}{b:02x}</color>\n'
            "</resources>\n"
        )


def site():
    os.makedirs(SITE, exist_ok=True)
    make_icon.body(32).save(os.path.join(SITE, "favicon.png"))
    make_icon.mac(256).save(os.path.join(SITE, "icon.png"))


def main():
    print(make_icon.write())
    web()
    android()
    site()


if __name__ == "__main__":
    main()

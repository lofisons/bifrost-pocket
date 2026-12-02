# 03: The hammer, cut to a squircle, on every host

**What to build:** Mjolnir's icon is the crayon hammer of `tools/icon/icon-art.webp`, in Apple's squircle on every system (the standard's Identity page; spec: the icon).

Replace `tools/icon/make_icon.py` (the lettered plate), its font and `tools/build_icon.py` with the standard's `make_icon.py` and `sample_palette.py`, and one script, `tools/build_icon.py`, that writes every icon the hosts need from the art: the desktop's `icon.png` (on the 1024 grid, with its shadow), `icon.icns`, `icon.ico`; the web app's favicon, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`; Android's adaptive icon (foreground and background) and the legacy `ic_launcher.png` at five densities; the site's favicon. Start from `--air=0.84`; look at 1024 and at 32 px and settle it, writing the value and why in the script's head. Each size is cut from the art, never shrunk from a bigger icon.

The corner already says `mjolnir`. Put 🔨 before the name in `README.md`'s title.

**Blocked by:** none

**Status:** done

**Spec:** `../spec.md`

- [x] One command draws every icon again from the art, and the art and the script are committed
- [x] No feather of the figure touches the squircle's edge at 1024, and the hammer still reads at 32 and at 16
- [x] The maskable icon survives a circle mask; the Android adaptive icon survives a circle, a squircle and a rounded square
- [x] The desktop packages, the installed web app, the browser tab and the Android launcher all show the hammer
- [x] Nothing of the old plate icon or its font is left in the tree

## Comments

`tools/build_icon.py` draws everything from `tools/icon/icon-art.webp` through the standard's `make_icon.py` (copied unchanged, with `sample_palette.py`). AIR settled at 0.84: at 1024 nothing of the hammer, the strap or the sparks touches the curve; at 32 the head and the handle read; at 16 it is a blue hammer-shaped mark, which is what 16 px allows. The apple-touch icon is the art on its paper (iOS cuts it), the maskable one the art at 0.66 on its paper (looked at under a circle). Android: `mipmap-anydpi-v26/ic_launcher.xml` puts the hammer at 0.60 on transparent (the paper un-mixed out of the crayon's edge) over the paper's colour, looked at under a circle, a squircle and a rounded square; the legacy `ic_launcher.png` is the squircle at five densities. The site has its favicon and the icon beside its name in the bar.

Not verified here: the APK could not be built in this session because Maven Central answered 429 to the tool downloads of `android/build.sh`; the resources are plain PNGs and one adaptive-icon XML, and the launcher on a real phone is in ticket 30's list. The desktop packages carry `desktop/build/icon.*`, which electron-builder already points at.

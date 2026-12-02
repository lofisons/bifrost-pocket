# 03: The hammer, cut to a squircle, on every host

**What to build:** Mjolnir's icon is the crayon hammer of `tools/icon/icon-art.webp`, in Apple's squircle on every system (the standard's Identity page; spec: the icon).

Replace `tools/icon/make_icon.py` (the lettered plate), its font and `tools/build_icon.py` with the standard's `make_icon.py` and `sample_palette.py`, and one script, `tools/build_icon.py`, that writes every icon the hosts need from the art: the desktop's `icon.png` (on the 1024 grid, with its shadow), `icon.icns`, `icon.ico`; the web app's favicon, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`; Android's adaptive icon (foreground and background) and the legacy `ic_launcher.png` at five densities; the site's favicon. Start from `--air=0.84`; look at 1024 and at 32 px and settle it, writing the value and why in the script's head. Each size is cut from the art, never shrunk from a bigger icon.

The corner already says `mjolnir`. Put 🔨 before the name in `README.md`'s title.

**Blocked by:** none

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] One command draws every icon again from the art, and the art and the script are committed
- [ ] No feather of the figure touches the squircle's edge at 1024, and the hammer still reads at 32 and at 16
- [ ] The maskable icon survives a circle mask; the Android adaptive icon survives a circle, a squircle and a rounded square
- [ ] The desktop packages, the installed web app, the browser tab and the Android launcher all show the hammer
- [ ] Nothing of the old plate icon or its font is left in the tree

# 0009 · Mjolnir becomes Bifrost Pocket, Bifrost's sketchbook

**Date:** 2026-12-08 · **Status:** accepted (the owner)

## Decision

Mjolnir is renamed **Bifrost Pocket**. It is to Bifrost what a pocket
sketchbook is to a studio: a lite app for catching a beat on the go (a phone
first, a browser, a desktop), whose sketches are finished in Bifrost.

1. **A sketching app, and only that.** Loops, drums by pad and by step, a
   piano roll, capture, the shelf of ready-made loops, a small timeline, the
   room, the punch effects, mix it, export. Nothing that makes it a
   workstation is added here: that is Bifrost.
2. **It feeds Bifrost.** The project file is Bifrost's `.lf` (ADR 0001), so a
   sketch opens in Bifrost as it is. *Send to bifrost* hands it over: on a
   desktop it is written into Bifrost's projects folder (Bifrost's own
   `projectsFolder` setting, else Documents/Bifrost), where Bifrost's Home
   lists it, and opened in Bifrost when Bifrost is installed
   (`desktop/bifrost.cjs`); on Android and in a browser it is saved as a `.lf`
   (offered to another app on Android) to be opened in Bifrost.
3. **No AI.** No assistant, no chat, no MCP server, no agent door (ADR 0003
   stands). A sketch is worked on with an assistant in Bifrost.
4. **No FM-1.** The layout made for the M-VAVE FM-1 running Sloop is removed;
   that controller moved to a project of its own. Any MIDI controller can
   still be learned (ticket 27); ticket 28 (controllers on Android) is dropped.

5. **Bifrost's icon.** Bifrost Pocket wears Bifrost's icon, the same picture
   cut the same way (`tools/build_icon.py` from Bifrost's art; the desktop's
   `icon.png`, `.icns` and `.ico` are Bifrost's files): one family, one mark.
   The name tells them apart.

## What keeps the old name

A person who had Mjolnir loses nothing, so what their data is kept under is
not renamed: the storage keys (`mjolnir.*`), the browser database
(`mjolnir`), the desktop page's origin (`app://mjolnir/`) and the Android
WebView's (`mjolnir.app`), the Android application id and the desktop app id
(`com.lofisons.mjolnir`), the signing key's file and alias, Mjolnir's
settings folder and Documents/Mjolnir when they are the ones there are. Old
sets (`.mjolnir`, format `mjolnir/1`) still open. In the project file, a
sound of this app's is still `engine: "mjolnir"`, as Bifrost and Valkyria
read it. The repository is `lofisons/bifrost-pocket` (it was `lofisons/mjolnir`).

Everything else says Pocket: the crates (`pocket-engine`, `pocket-app`,
`pocket-web`, `pocket-sounds`, `pocket-lf`, `pocket-bench`), `data-pocket`,
`window.pocket`, `POCKET_*` settings, the module `pocket.wasm`, the packages
(`Bifrost-Pocket-<version>-…`).

## Why

The two apps were one project file with two names that said nothing of each
other. Named for Bifrost, the small app says what it is for: the first
minutes of a song, before Bifrost.

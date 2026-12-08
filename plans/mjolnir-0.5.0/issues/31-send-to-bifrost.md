# 31: Send to Bifrost

**What to build:** Bifrost Pocket is Bifrost's sketchbook (ADR 0009): one key hands the sketch to Bifrost. On a desktop, *send to bifrost* (the set face, and File → Send to Bifrost, ctrl shift B) writes the project as it is now into Bifrost's projects folder (Bifrost's own `projectsFolder` in its `config.json`, else Documents/Bifrost) under a name of its own, never over another, and opens it in Bifrost when Bifrost is installed (where its installers leave it: an AppImage in ~/Applications, ~/Downloads or ~/.local/bin, /opt/Bifrost; Programs\Bifrost; /Applications/Bifrost.app), else shows the file in its folder. The project in Pocket stays as it was: bound to its own file, its unsaved mark kept. On Android and in a browser the sketch is saved as a `.lf` (on Android, offered to another app) to be opened in Bifrost.

**Blocked by:** 19, 25

**Status:** done

**Checks:** `desktop/bifrost.test.cjs` (the folder, a free name, Bifrost found); `desktop/tests/bifrost.cjs` in the real window (written into the folder as it is now, Bifrost started with it, the project here unchanged, said, a second send beside the first). Bifrost reading what Pocket writes is `crates/engine/tests/bifrost-reader.mjs`.

## Comments

**2026-12-08.** Done with the rename. Bifrost is found, not asked for: Pocket does not open a `.lf` with the system's default app, because where Bifrost is not installed that default may be Pocket itself.

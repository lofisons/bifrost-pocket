# 25: The desktop app saves files, recovers, and is tested in its real window

**What to build:** Bring the desktop shell to what Bifrost's does (spec: the desktop app; ADR 0002).

A sandboxed window with a preload exposing `window.mjolnirDesktop`; IPC handlers that check their sender; a permission allowlist. A projects store: the library folder of `.lf` files, recent files, recovery copies beside each file, three dated backups. Save, Save As and Save a copy; the title's dot for unsaved changes; *save / don't save / cancel* on close, quit and open. A file is written beside the old one and renamed over it. `.lf` and `.mjolnir` associations; a file from the system queued until the page is ready. A menu without Agent. A check for a newer release at start that only shows a line with a link.

`desktop/tests/*.cjs` drive the built app, and `scripts/desktop-tests.mjs` runs every file there (`pnpm desktop:test:all`), under `xvfb-run` without a screen.

**Blocked by:** 19

**Status:** done (the Windows and Mac packages need wine, xorriso and rcodesign on the machine that runs `scripts/release.sh`; not tried here)

**Spec:** `../spec.md`

- [x] Save writes the file the project was opened from; Save As binds to the new one; the dot appears on a change and goes on save
- [x] Closing with changes asks; each of the three answers does what it says
- [x] Killing the app with unsaved changes and starting it again offers them back; a clean close leaves no recovery folder
- [x] `mjolnir some.lf` on the command line, and a second start with another file, open the files in the one window
- [x] A newer release at a stubbed address shows the line; no file is downloaded
- [x] `pnpm desktop:test:all` runs every test file found and names the ones that failed
- [ ] The packages for Linux, Windows and Mac build from `scripts/release.sh` on Linux (Linux built here; Windows and Mac need wine, xorriso and rcodesign, which this machine lacks)

## Comments

- 2026-12-08: The shell is Bifrost's, cut to a project that is one file of
  bytes. `desktop/preload.cjs` is the page's only door
  (`window.mjolnirDesktop`); `desktop/main.cjs` checks every handler's sender
  (this window, `app://mjolnir/`), allows the microphone and MIDI only,
  keeps the page on its own origin and sends links to the system's browser.
  `desktop/projects.cjs` is the store, without Electron: the library folder
  (Documents/Mjolnir, `MJOLNIR_PROJECTS`), recent files, a file written
  beside the old one and renamed over it, three dated backups in
  `backups/`, and one recovery copy, beside the file (`.Name.lf.recovery/`)
  or in the app's data for a project with no file yet. The page
  (`ui/src/lib/app.ts`, `ui/src/lib/desktop.ts`) takes the unsaved mark from
  the engine's own (`project.session.dirty`), writes the recovery copy where
  the browser keeps its library, and asks *save / don't save / cancel*
  before a new or opened project replaces unsaved changes; closing asks in
  the shell. The set face lists the folder's projects and the recent files,
  with *save*, *save as* and *show the folder*. The browser's library of an
  earlier desktop version is carried into the folder once. `.lf` is
  registered as an editor at the Alternate rank (Bifrost is its owner) and
  `.mjolnir` for old sets. `desktop/updates.cjs` reads the latest release
  at start (`MJOLNIR_UPDATE_URL` for a stub) and the status bar shows one
  line with a link; nothing is downloaded.
- Tests: `desktop/projects.test.cjs` (7, in `pnpm test:unit`) and
  `desktop/tests/` (files 14, close 6, recovery 7, instance 4, updates 5),
  run by `scripts/desktop-tests.mjs` (`pnpm desktop:test:all`). The
  recovery and instance tests start Mjolnir as processes of their own and
  kill them outright.

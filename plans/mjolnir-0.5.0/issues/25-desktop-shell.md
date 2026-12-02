# 25: The desktop app saves files, recovers, and is tested in its real window

**What to build:** Bring the desktop shell to what Bifrost's does (spec: the desktop app; ADR 0002).

A sandboxed window with a preload exposing `window.mjolnirDesktop`; IPC handlers that check their sender; a permission allowlist. A projects store: the library folder of `.lf` files, recent files, recovery copies beside each file, three dated backups. Save, Save As and Save a copy; the title's dot for unsaved changes; *save / don't save / cancel* on close, quit and open. A file is written beside the old one and renamed over it. `.lf` and `.mjolnir` associations; a file from the system queued until the page is ready. A menu without Agent. A check for a newer release at start that only shows a line with a link.

`desktop/tests/*.cjs` drive the built app, and `scripts/desktop-tests.mjs` runs every file there (`pnpm desktop:test:all`), under `xvfb-run` without a screen.

**Blocked by:** 19

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Save writes the file the project was opened from; Save As binds to the new one; the dot appears on a change and goes on save
- [ ] Closing with changes asks; each of the three answers does what it says
- [ ] Killing the app with unsaved changes and starting it again offers them back; a clean close leaves no recovery folder
- [ ] `mjolnir some.lf` on the command line, and a second start with another file, open the files in the one window
- [ ] A newer release at a stubbed address shows the line; no file is downloaded
- [ ] `pnpm desktop:test:all` runs every test file found and names the ones that failed
- [ ] The packages for Linux, Windows and Mac build from `scripts/release.sh` on Linux

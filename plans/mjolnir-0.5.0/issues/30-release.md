# 30: Mjolnir 0.5.0 is written up, checked by a person, and versioned

**What to build:** Rewrite what describes the app: `README.md` (🔨, what it is beside Bifrost, what it does), `guide/GUIDE.md` (every face as it now is, the lessons, the mix, the tuner, the sampler, controllers, project files), `guide/ARCHITECTURE.md` (the crates, the vendored code, the file), `INSTALL.md`, `SAMPLES.md`, `CONTRIBUTING.md` (the bar; the look is the lofisons standard, not VSGARD), `site/index.html`, and the changelog's 0.5.0 in the app's own voice, including what was removed. Take every screenshot again. Set 0.5.0 everywhere. Build every package with `scripts/release.sh`.

Then the checks only a person can do, each ticked here by who did it: the Android package on a real phone (sound, microphone, opening and sharing a `.lf`, *send to bifrost*); the Windows installer and the Mac disk image opened once each; a sketch sent from Bifrost Pocket to Bifrost (on a desktop with both installed, and from a phone) and back; every shelf sound heard once; each demo mixed in three genres; the piano after its first load; and the measure of the release: a person who has never made music finishes an eight-bar beat with drums, bass and chords in under five minutes on a phone.

Write what Bifrost should learn (`lf-mapping.md`, "proposed as lf/1.1") into an issue for Bifrost's own plan, and ask the owner to add 🔨 to the standard's identity table.

**Blocked by:** 03, 07, 16, 17, 20, 24, 25, 26, 28, 29

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] No document, page or string names another lofisons product except Bifrost as the sibling (a grep is in this ticket)
- [ ] The guide describes every face, sheet and gesture that exists and none that does not
- [ ] Every check in `AGENTS.md` passes
- [ ] Each of the person's checks is ticked with a name and a date
- [ ] The five-minute measure was tried with a real beginner, and the time is written here
- [ ] The version is 0.5.0 in the workspace, `package.json`, the desktop, the Android manifest and the site

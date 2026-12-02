# 29: One export sheet

**What to build:** One sheet, from the timeline, the set face and ctrl e: *what* (the song; this section as a loop; one file per track; MIDI; the project as `.lf`) and *how* (WAV, 16 or 24 bits). It remembers its choices, shows progress, can be cancelled, and gives several files as one zip. A bounce that would clip is lowered as a whole and says by how much. The song is bounced with the mix as it is; the bounce's first thirty seconds become the project's `preview.wav`.

**Blocked by:** 19, 15

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Each of the five choices gives the right file on the web, the desktop and Android
- [ ] Cancelling stops the bounce and leaves no file
- [ ] A song that would clip is lowered and the sheet says by how many dB
- [ ] The sheet opens on the choices made last time
- [ ] After an export, saving the project writes a `preview.wav` that plays from the set face's list

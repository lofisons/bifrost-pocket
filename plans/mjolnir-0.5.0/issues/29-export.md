# 29: One export sheet

**What to build:** One sheet, from the timeline, the set face and ctrl e: *what* (the song; this section as a loop; one file per track; MIDI; the project as `.lf`) and *how* (WAV, 16 or 24 bits). It remembers its choices, shows progress, can be cancelled, and gives several files as one zip. A bounce that would clip is lowered as a whole and says by how much. The song is bounced with the mix as it is; the bounce's first thirty seconds become the project's `preview.wav`.

**Blocked by:** 19, 15

**Status:** done (the desktop and Android: not tried here)

**Spec:** `../spec.md`

- [x] Each of the five choices gives the right file on the web (the desktop and Android: not tried here)
- [x] Cancelling stops the bounce and leaves no file
- [x] A song that would clip is lowered and the sheet says by how many dB
- [x] The sheet opens on the choices made last time
- [x] After an export, saving the project writes a `preview.wav` that plays from the set face's list

## Comments

- 2026-12-08: The engine bounces for the sheet a second of the song at a
  time in the render worker (`mj_export_begin`, `mj_export_step`,
  `mj_export_result`), so the sheet says how far it is and Cancel ends the
  worker. `export::wav_bytes_in` writes 16 or 24 bits; `fit_under_ceiling`
  lowers a bounce that would clip to -0.1 dBFS as a whole and says by how
  much; `preview_wav` is the mix's first thirty seconds in one channel at
  half the rate. `set_preview` lays it into the project file from the next
  save (`Controller::set_preview`), and the list of projects plays it
  (`zipEntry` reads it from the stored file). The sheet keeps its choices in
  `localStorage` (`mjolnir.export`). Tests: export's and the controller's in
  Rust, `zip.test.mjs`, and "the song places, moves and exports" in
  `tests/app.spec.ts` (each choice's file, 16 bits read back, the sheet
  reopened on the last choice, cancel, the preview in the list). Not tried
  here: an export from the desktop window (its save dialog) and Android (no device).

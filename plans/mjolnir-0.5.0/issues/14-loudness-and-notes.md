# 14: How loud the song is, and what to fix

**What to build:** The master shows the song's loudness and the mix face can list what is wrong, using the vendored analysis.

The engine measures the master: integrated and short-term loudness (BS.1770, gated) and true peak, sent with the status. Under the master's fader, one line: "−14.2 LUFS · peak −1.0", the peak in the warning colour when over the ceiling. *notes* bounces the song and each track in the render worker and lists what `track_notes` and `mix_notes` find, each as what was found → what to try, in English and Spanish, naming the track. An action `measure` answers with the numbers and the notes.

**Blocked by:** 09a, 06a

**Status:** done

**Spec:** `../spec.md`

- [x] Loudness matches BS.1770's test signals within 0.1 LU (engine test)
- [x] A song made to clip, one out of phase and one silent each give the right note
- [x] The reading moves while the song plays and does not re-render the app
- [x] Every note has an English and a Spanish text and names its track
- [x] `measure` answers at the one door

## Comments

**Live.** `crates/engine/src/loudness.rs` measures the master while the song plays: BS.1770 integrated loudness on the mixing engine's K-weighting, gated (−70 absolute, −10 relative) over a fixed histogram of 0.1 LU bins so nothing is allocated on the audio path (the mixing engine's own `Loudness` keeps every block in a growing list, fine offline, not in a callback); short-term over the last three seconds; true peak four times oversampled. It restarts when the song starts and goes out with the status as `lufs`, `lufs_short` and `true_peak`. The 997 Hz tests read within 0.1 LU at 48 and 44.1 kHz (−3.01 on one side, 0 on both, −20 at a tenth); the gate drops a quieter half; a tone at a quarter of the rate whose samples miss its tops reads its true peak. The demos' render hashes are unchanged (it measures, it does not touch the sound).

**On screen.** Under the master: "−14.2 LUFS · peak −1.0", written into the element by `loudnessLine` straight from the status (`lib/meters.ts`), so it moves without re-rendering anything; the line takes the warning colour when the true peak passes −1.

**Notes.** `crates/app/src/measure.rs`: the song and every track that plays bounced alone (`measure`), then `judge` runs the mixing engine's `analyze`, `track_notes` and `mix_notes` and says each note in English and Spanish, naming the track. A track's part for the notes: a kit is drums, then its name, then how it sounds. The genre is the project's new `mix_genre` (lo-fi until ticket 15 asks). The action `measure` answers at the door; on the web the mix face's *notes* runs the same in the render worker (`mj_render` with `what = -2`) while the song plays, and lists them in the person's language. Tests: a clipping track, an out-of-phase one and a silent one each get their note in both languages; a song too quiet for trap is told to mix again; `measure` at the door changes nothing and adds no undo; Playwright reads the line and opens the notes.

Measuring the demo (a minute and a half, five tracks) took about 25 seconds in the worker on this machine; the key says "listening…" meanwhile.

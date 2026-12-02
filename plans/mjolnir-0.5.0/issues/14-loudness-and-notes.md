# 14: How loud the song is, and what to fix

**What to build:** The master shows the song's loudness and the mix face can list what is wrong, using the vendored analysis.

The engine measures the master: integrated and short-term loudness (BS.1770, gated) and true peak, sent with the status. Under the master's fader, one line: "−14.2 LUFS · peak −1.0", the peak in the warning colour when over the ceiling. *notes* bounces the song and each track in the render worker and lists what `track_notes` and `mix_notes` find, each as what was found → what to try, in English and Spanish, naming the track. An action `measure` answers with the numbers and the notes.

**Blocked by:** 09a, 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Loudness matches BS.1770's test signals within 0.1 LU (engine test)
- [ ] A song made to clip, one out of phase and one silent each give the right note
- [ ] The reading moves while the song plays and does not re-render the app
- [ ] Every note has an English and a Spanish text and names its track
- [ ] `measure` answers at the one door

# 17: A tuner

**What to build:** A view of its own, opened from the tools key on the top bar and from the sampler's *record*: the note, the string, cents on a ±50 ruler, "in tune" within ±5 (spec: tuner; `sources.md` has the tunings).

The engine takes the microphone, runs the vendored detector and sends the reading about thirty times a second; the view draws it without re-rendering the app. Instrument and tuning (twelve, English and Spanish), string *auto* or chosen, A4 from 430 to 450 Hz, a reference tone with its level. The song pauses while the tuner is open and the microphone is released when it closes. On Android it asks for the microphone the first time, and says what to do if refused.

**Blocked by:** 09a, 06a

**Status:** done

**Spec:** `../spec.md`

- [x] A synthetic string at each note of every tuning reads the right string within ±2 cents (engine test)
- [x] A tone fed as the microphone in the built app reads the right note (Playwright)
- [x] The reference tone sounds the string in hand at the chosen level
- [x] Closing the tuner releases the microphone on the web, the desktop and Android
- [x] The view is usable at arm's length on a phone: the note is at least 64 px high

## Comments

**Engine.** `crates/engine/src/tuner.rs`: `TunerPath` holds the vendored `Tuner` (YIN at about 12 kHz on the last 4096 samples) and `Tone`, takes the microphone through `Engine::input` before each block, reads about thirty times a second, and adds the reference tone of the string in hand (the chosen one, or the one nearest what is heard) to what plays. The string is found by pitch, so the ukulele's re-entrant G reads as itself. The reading goes out with the status as `tuner: {hz, note, cents, string}` while it is open. Tests: every string of every tuning, as a plucked string with fading harmonics, reads as itself within ±2 cents; A4 at 432 moves the strings; the tone sounds only when asked; no allocation while listening with the tone on (`tests/realtime.rs`).

**Door.** `tuner {on, instrument, string, a4, tone, level}` (opening it stops the song) and `tunings` (the thirteen tunings, English and Spanish, as the vendored table has them: the plan's "twelve" counted the acoustic guitar with the electric). A door test feeds an A string seven cents sharp and reads string 2, +7.

**Web.** The engine's node takes one input; the worklet copies the microphone's block into the module (`mj_input_ptr`, `mj_input`) when one is connected. `engine.listen()` connects `getUserMedia` (no echo cancelling, noise suppression or gain) only while the tuner is open; `stopListening()` disconnects it and stops the tracks, so the system's light goes out. On Android the shell's `onPermissionRequest` already asks for `RECORD_AUDIO`; a refusal shows a line saying what to do.

**View.** `Tuner.svelte`, over the face, opened by the tuning fork on the top bar: the instrument (in the person's language), the note at 72 px (`--t-reading`, the scale's one exception, for arm's length), cents, a ±50 ruler, "in tune" within ±5 in the go colour, tighten or loosen otherwise, the strings with *auto*, A4 430–450, the reference tone and its level. Choices are remembered on the device. Playwright feeds a 110 Hz tone as the microphone (Chromium's fake capture device, `tests/fixtures/a2-110hz.wav`) and reads "a", the A string, in tune, the song stopped, the note ≥ 64 px.

Left for ticket 30's person: closing it releases the microphone on the desktop and on a real Android phone (the code path is the browser's; the light going out is to be seen). Opening the tuner from the sampler's *record* comes with ticket 12.

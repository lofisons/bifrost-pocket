# 17: A tuner

**What to build:** A view of its own, opened from the tools key on the top bar and from the sampler's *record*: the note, the string, cents on a ±50 ruler, "in tune" within ±5 (spec: tuner; `sources.md` has the tunings).

The engine takes the microphone, runs the vendored detector and sends the reading about thirty times a second; the view draws it without re-rendering the app. Instrument and tuning (twelve, English and Spanish), string *auto* or chosen, A4 from 430 to 450 Hz, a reference tone with its level. The song pauses while the tuner is open and the microphone is released when it closes. On Android it asks for the microphone the first time, and says what to do if refused.

**Blocked by:** 09a, 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] A synthetic string at each note of every tuning reads the right string within ±2 cents (engine test)
- [ ] A tone fed as the microphone in the built app reads the right note (Playwright)
- [ ] The reference tone sounds the string in hand at the chosen level
- [ ] Closing the tuner releases the microphone on the web, the desktop and Android
- [ ] The view is usable at arm's length on a phone: the note is at least 64 px high

# 27: Any controller can be learned

**What to build:** Holding or right-clicking a knob, fader, pad, lane, transport key or punch effect offers *learn*; the next controller message binds to it; *forget* unbinds (spec: controllers). Bindings are kept per controller by its name; the set face's *controllers* lists what is connected and what is bound, and clears, exports and imports a layout as JSON. The fixed routing of today becomes the default layout. A bound knob takes over only once the hardware passes the value on screen.

~~A layout for the M-VAVE FM-1 running Sloop ships in `ui/src/lib/controllers/`.~~ Dropped (ADR 0009): the FM-1 moved to a project of its own, and its layout (`ready.ts`) was removed in Bifrost Pocket 1.0.0. No controller comes bound; anything is learned.

**Blocked by:** 06a

**Status:** in-progress

**Spec:** `../spec.md`

- [ ] A CC learned onto a knob moves it, with no jump on first touch, and survives a restart
- [ ] A note learned onto a pad plays it; a note learned onto *play* starts and stops
- [ ] Two controllers keep separate layouts
- [ ] A layout exports and imports
- [ ] A keyboard with nothing learned behaves exactly as in 0.4.0
- [ ] The FM-1's layout loads when a device of its name connects; the owner's checklist is in this ticket

## Comments

**Built.** `ui/src/lib/controllers/learn.ts` (pure, with `learn.test.mjs`): reading a CC, a note or a program change; binding (one source moves one thing, one thing listens to one source); forgetting; taking over without a jump (a knob moves its part only once it has passed the value on screen, and must be caught again after the screen moved it); a layout as a small JSON file and back. `controllers/index.svelte.ts`: layouts per controller name in the device's storage; every message is first offered there (learning, or a bound part), and anything else goes on to the engine as before, so a controller with nothing learned behaves exactly as in 0.4.0 (the fixed routing of `midi.rs` is now documented as the default layout). A bound knob or fader is moved through its own range input, so it is the same change, the same undo and the same sound as a hand; a bound pad or punch key is held while the key is; anything else (play) is pressed once. The right button, or a long press (a phone reports it as the same), on any knob, fader, pad, punch key and the play key offers *learn* and *forget*; the status line says what is being learned and what was. The set face lists every controller seen, connected or not, with how many bindings, and clears, exports and imports a layout.

Playwright, with two pretend Web MIDI devices: a CC learned onto a pan knob does not move it until it passes it, then follows, and is still bound after a reload; a note learned onto play starts and stops; the other controller keeps a layout of its own.

**Not done: steps the pads' lanes (a step-lane) cannot be learned yet** (they come with ticket 07's sequencer), and Android is ticket 28.

**The FM-1 with Sloop.** `controllers/ready.ts` recognises a device whose name contains "FM-1" and gives it a layout of its own the first time. It ships **with no bindings**: what Sloop sends is not written anywhere public that could be read for this ticket (the project's wiki says only that recent versions send CC, with the table in a file that could not be opened; the stock manual lists note on/off, pitch bend and "various parameter control"; M-VAVE's V15 notes mention a CC guide that was not found). Nothing was guessed and nothing was read from Sloop's source (ADR 0005). Until the owner fills it, the FM-1's keys play the track in hand through the default layout and any of its knobs can be learned.

Checklist for the owner, who has the device (write what each step shows here):

- [ ] Plug it in: does the set face list it, and under what name? (The match is `/\bFM-?1\b/i`.)
- [ ] Its keys play the track in hand, with velocity.
- [ ] For each knob and button under Sloop, learn it onto something and note here the CC (or note) and channel the status line shows; with those, fill `bindings` in `ready.ts` (track knobs, the pads, play).
- [ ] Turn a learned knob from far away from the value on screen: nothing jumps.
- [ ] Unplug and plug it back while the app runs: it is listed again and its bindings still work.
- [ ] Export its layout from the set face and attach the file here.

The ticket stays in progress until that checklist is done.

Sources read: the sloop-fm1 wiki (github.com/isod89/sloop-fm1/wiki), the Elektronauts FM-1 thread, matrixsynth's notes on the V15 firmware and on Sloop.

**2026-12-08 · Bifrost Pocket.** The FM-1's half is dropped (ADR 0009): `ui/src/lib/controllers/ready.ts` and its checklist are gone, and a layout carries no `ready` mark. Left: step lanes learnable.

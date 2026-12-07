# 13: Pitch shift, tape echo and lo-fi, on a track and on the song

**What to build:** A track and the master have an ordered list of effects. The sound page's *fx* shows a track's as rows, adds one of three (pitch shift, tape echo, lo-fi) up to three, reorders, bypasses and removes them; each row opens its knobs (`sources.md` has them). Actions: `add_effect`, `set_effect`, `move_effect`, `remove_effect`.

The shared echo becomes the vendored tape echo: time or a note value that follows the tempo, feedback, tone, wobble, drive, ping pong; the mix face's echo controls are those. The master's tape, warmth and vinyl become the vendored lo-fi unit and gain crush, age and width; the limiter stays last. Old sets' echo and master values map onto the new knobs so that they sound as before. The room, the pump and the punch strip are untouched.

Pitch shift's smooth mode adds a window of latency: the track is compensated so it stays in time.

**Blocked by:** 09b, 06a

**Status:** done

**Spec:** `../spec.md`

- [x] Each effect processes with no allocation, and its own tests pass in the engine's path
- [x] The echo set to 1/8. follows a tempo change while playing, with no click
- [x] A track with pitch shift in smooth mode stays in time with the others (a render test on a click)
- [x] The three demos sound as before within 0.5 dB and the same echo time (a test)
- [x] Adding, moving, bypassing and removing an effect are each one step of undo, while the song plays
- [x] On a phone, *fx* and an effect's knobs fit one screen

**Done.** The engine (its own commit): `crates/engine/src/effects.rs` puts the vendored loki, draupnir and sindri on a track's chain and the master's (three at most), compensates pitch shift's latency, and the shared echo and the master's lo-fi are the vendored units; `tests/effects.rs` holds the acceptance tests (the demos within 0.22 dB, the echo's time, a tempo change, pitch shift in time). The interface: lofisounds has `Device` and `Chain` (drawn there first, from their proposals, with `chainDrop` and `deviceState` and their tests). The sound page's *fx* is `components/Effects.tsx`: the chain (add from a menu, bypass, drag or alt and an arrow to move, remove) and the picked effect's knobs, from the engine's description of each effect (`lib/effects.ts`, tested). The mix face's master gains crush, age and width, the shared echo's knobs (time, sync, feedback, tone, wobble, drive, ping pong) and the master's own chain. `tests/effects.spec.ts`: every change is one step of undo while the song plays; a knob changes its value; on a phone the chain and an effect's knobs fit one screen; the master's echo and chain.

## Comments

- A knob turned by one key press jumped back: its checkpoint's answer came after the live change and was adopted over it. `act` now counts the calls and, when a later one went out, asks for the project as it is (`lib/app.ts`).

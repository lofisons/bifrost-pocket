# 13: Pitch shift, tape echo and lo-fi, on a track and on the song

**What to build:** A track and the master have an ordered list of effects. The sound page's *fx* shows a track's as rows, adds one of three (pitch shift, tape echo, lo-fi) up to three, reorders, bypasses and removes them; each row opens its knobs (`sources.md` has them). Actions: `add_effect`, `set_effect`, `move_effect`, `remove_effect`.

The shared echo becomes the vendored tape echo: time or a note value that follows the tempo, feedback, tone, wobble, drive, ping pong; the mix face's echo controls are those. The master's tape, warmth and vinyl become the vendored lo-fi unit and gain crush, age and width; the limiter stays last. Old sets' echo and master values map onto the new knobs so that they sound as before. The room, the pump and the punch strip are untouched.

Pitch shift's smooth mode adds a window of latency: the track is compensated so it stays in time.

**Blocked by:** 09b, 06a

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Each effect processes with no allocation, and its own tests pass in the engine's path
- [ ] The echo set to 1/8. follows a tempo change while playing, with no click
- [ ] A track with pitch shift in smooth mode stays in time with the others (a render test on a click)
- [ ] The three demos sound as before within 0.5 dB and the same echo time (a test)
- [ ] Adding, moving, bypassing and removing an effect are each one step of undo, while the song plays
- [ ] On a phone, *fx* and an effect's knobs fit one screen

# Mjolnir 0.5.0: the plan

Mjolnir becomes the easy, fast half of a pair: a beat and a song made on a phone, in a browser or on a desktop without having to know music, in the same project file Bifrost opens. Ready-made loops and lessons to start from; one instrument with four knobs per sound; one key that mixes the song; a tuner, a sampler and three effects built in; the lofisons look and a new icon; a proper desktop app. The agent door and the plugin go.

Nothing here is built yet. This is the specification and the tickets to build it from.

- [`spec.md`](spec.md): the problem, the solution, the design rules, the user stories and every decision.
- [`lf-mapping.md`](lf-mapping.md): how Mjolnir's project becomes Bifrost's `.lf` and back, field by field.
- [`sources.md`](sources.md): what comes from which lofisons repository, at which revision, and what is left behind.
- [`lessons.md`](lessons.md): hints, words, the lesson format, and the ten lessons.
- [`issues/`](issues): 30 tickets, each a slice that can be shown working, with what blocks it.
- Decisions that outlive this release: [`../adr/`](../adr). Words: [`../../GLOSSARY.md`](../../GLOSSARY.md). How tickets are worked: [`../README.md`](../README.md).

## How to work it

Start from `dev` (0.4.0), not `main` (0.3.0). One ticket per fresh session. Take the lowest-numbered ticket whose blockers are all `done`; set its `Status` to `in-progress` first and to `done` in the commit that finishes it, after the checks in `AGENTS.md`.

## The tickets and what blocks what

| # | Ticket | Blocked by |
|---|---|---|
| 01 | [The agent's skills, and one command per kind of check](issues/01-tooling.md) | none |
| 02 | [The plugin and the agent door are gone](issues/02-remove-plugin-and-agent-door.md) | none |
| 03 | [The hammer, cut to a squircle, on every host](issues/03-icon.md) | none |
| 04 | [The lofisons theme: tokens, type, scale, light and dark from the system](issues/04-theme.md) | 01 |
| 05 | [Track colours are the icon's bands](issues/05-bands.md) | 04 |
| 06a | [Knobs, faders, meters and menus are audio/ui's](issues/06a-controls-on-audio-ui.md) | 05 |
| 06b | [Every part has a name, and the tests find parts by it](issues/06b-every-part-named.md) | 06a |
| 07 | [Pads, keys, lanes, the roll, the timeline and waveforms are audio/ui's](issues/07-surfaces-on-audio-ui.md) | 06a |
| 08 | [The sound makers are a crate of their own](issues/08-sounds-crate.md) | 02 |
| 09a | [The instrument, the mixing engine and the tuner are in the tree](issues/09a-vendor.md) | 08 |
| 09b | [The sampler, the three effects and their shared core are in the tree](issues/09b-vendor-volundr.md) | 08 |
| 10 | [Every melodic sound is a program of one instrument](issues/10-one-instrument.md) | 09a |
| 11 | [Four knobs per sound, a pad for two of them, and everything else under more](issues/11-sound-knobs.md) | 10, 06a |
| 12 | [The sampler: keys, one shot, hits and grains, and parts kept as files](issues/12-sampler.md) | 09b, 07 |
| 13 | [Pitch shift, tape echo and lo-fi, on a track and on the song](issues/13-effects.md) | 09b, 06a |
| 14 | [How loud the song is, and what to fix](issues/14-loudness-and-notes.md) | 09a, 06a |
| 15 | [One key mixes the song](issues/15-mix-it.md) | 13, 14 |
| 16 | [Compare with the untouched sound](issues/16-compare.md) | 15 |
| 17 | [A tuner](issues/17-tuner.md) | 09a, 06a |
| 18 | [Reading and writing the `.lf` container](issues/18-lf-container.md) | none |
| 19 | [A project is an lf project: the model, saving, and old sets](issues/19-model-takes-lf-shape.md) | 18, 10, 12, 13 |
| 20 | [Mjolnir plays what it can of a Bifrost project, and says what it can't](issues/20-play-what-bifrost-made.md) | 19 |
| 21 | [A shelf of 226 ready-made loops, in the song's key](issues/21-ready-made-loops.md) | 10, 07 |
| 22 | [Start a beat from a style](issues/22-start-a-beat.md) | 21 |
| 23 | [Every control says what it does](issues/23-hints-and-words.md) | 06b, 07 |
| 24 | [Ten lessons, done by playing](issues/24-lessons.md) | 22, 23, 11, 15, 29 |
| 25 | [The desktop app saves files, recovers, and is tested in its real window](issues/25-desktop-shell.md) | 19 |
| 26 | [Opening and sharing a project on Android and in the installed web app](issues/26-android-and-installed-web.md) | 19, 03 |
| 27 | [Any controller can be learned, and the FM-1 comes ready](issues/27-midi-learn.md) | 06a |
| 28 | [Controllers on Android](issues/28-android-midi.md) | 27 |
| 29 | [One export sheet](issues/29-export.md) | 19, 15 |
| 30 | [Mjolnir 0.5.0 is written up, checked by a person, and versioned](issues/30-release.md) | 03, 07, 16, 17, 20, 24, 25, 26, 28, 29 |

## The lines of work

After 01, 02 and 03, which block nothing on each other:

- **The look** (04 → 05 → 06a → 07, and 06b): every later ticket that draws something draws it on these.
- **The engines** (08 → 09a, 09b), then three lines side by side: **sounds** (10 → 11, and 12), **effects and mixing** (13, 14 → 15 → 16, and 17), **the file** (18 → 19 → 20).
- **Starting and learning** (21 → 22, 23, then 24), which leans on most of the above.
- **The hosts** (25, 26), **controllers** (27 → 28), **export** (29).
- **The release** (30).

Ticket 10 begins by measuring whether the instrument is affordable on a phone. It is the one place the plan can be stopped by a number; do it early.

## What a person must do

Agents can build and test almost all of this. Not these, which are gathered in ticket 30 and named in the tickets they belong to: listening (the sounds' four knobs, the mixes, the piano); a real Android phone; a Windows and a Mac machine; the M-VAVE FM-1; fixtures saved from Bifrost; and one real beginner with a phone and five minutes.

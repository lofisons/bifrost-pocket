# Mjolnir and the project file (`.lf`)

How Mjolnir's project becomes `lf/1` and back. The format itself is Bifrost's `docs/lf-format.md` (read at `63c201c`, Bifrost 0.7.0); this page says only what Mjolnir does with each part of it. Where this page and that document disagree, that document is right and this page is fixed.

Names on the left are Mjolnir 0.4.0's (`crates/engine/src/model.rs`); on the right, lf's.

## The rule

Mjolnir's model **takes lf's shape** wherever lf has a shape for the thing (ADR 0001). What lf has no place for is written as extra fields, which every `lf/1` reader must keep, and proposed to Bifrost as `lf/1.1` (last section). There is no private `mjolnir` section holding a second copy of the song.

## Container

| Entry | Mjolnir writes | Mjolnir reads |
|---|---|---|
| `manifest.json` | `format: "lf/1.0"`, `app: "Mjolnir"`, `version`, `written`, `ticks: 48`, `features` (below); unknown fields it read, back | refuses a newer major; opens a newer minor with a notice |
| `project.json` | the project (below), laid over the JSON it read | whole |
| `summary.json` | anew every save, from the project (as the format lists it) | for the set face's list |
| `preview.wav` | the song's first thirty seconds as last bounced, 16-bit mono; written when the song was bounced since the last save (an export, a mix), else the old one kept | played from the set face's list |
| `audio/<id>.wav` | one per recording: 16-bit PCM mono; unchanged ones copied byte for byte | on demand; any channel count, 16-bit or float |
| anything else | copied back byte for byte | not read |

## Features Mjolnir writes

`recordings` (a sampler sound or an audio clip exists), `samplers`, `effects` (any of its four effects in use), `buses` and `sends` (always: the room and the echo), `automation` (song automation it kept from Bifrost has a point), `markers`, `loop`, `time-signature`, plus any feature the file it read listed and that is still true (`plugins`, `comping`, `sidechain`, `chats`).

## What Mjolnir does with each feature it reads

| Feature | Plays | Shows | Edits | Keeps |
|---|---|---|---|---|
| `recordings`, audio tracks | plain clips: start, length, offset, gain, fades, muted; read from the file when it opens, held as 16-bit; up to 10 minutes on a phone, 30 on a desktop (the longest left silent past that) | a lane with the waveform; a muted clip hatched | not yet (ticket 20 plays and shows them) | yes |
| …with `speed`, `stretch`, `semitones`, `reverse` | no (the clip is silent) | hatched, with the reason as its hint | not yet | yes |
| `comping` | no (the comp's track is silent) | the track, greyed | no | yes |
| `samplers` | yes | the sampler | yes | yes |
| `plugins` | no (an instrument plugin: the track is silent; an effect plugin: skipped) | the track or effect, greyed, "plays in Bifrost" | no | yes |
| `effects` | `loki`, `draupnir`, `sindri`, `freya`; the room's `reverb`. Any other class is skipped | each as a row; unknown ones greyed | the four | yes |
| `buses`, `sends` | the room and the echo (below). Another bus passes its tracks to the master, its level and effects skipped (a line of the notice) | — | — | yes |
| `sidechain` | no | — | no | yes |
| `automation` | `level`, `pan`, `tone`, `drive`, `echo` on tracks, `level` on the master, straight lines between points; anything else is a line of the notice | not yet | no | yes |
| `markers` | — | on the timeline's ruler | no | yes |
| `loop` | yes (the song loops between its bars; one over the whole song is plain looping) | its bars on the loop key | on, off | yes |
| `chats` | — | never | no | yes |
| `time-signature` | yes | yes | yes | yes |

Every "no" in *plays* is one line of the notice shown once when the file is opened.

## The project

| Mjolnir | lf | Notes |
|---|---|---|
| `name` | `name` | |
| (new) `id` | `id` | made when a project is made; kept for ever |
| `bpm` | `bpm` | |
| `swing` 0..1 | `swing` 0–100 | × 100 |
| `meter {beats, unit}` | `beats`, `unit` | lf's `beats` are quarter notes in a bar: 6/8 is `beats: 3, unit: 8`. Mjolnir's nine meters all map; a file in a meter Mjolnir lacks plays in it and offers the nine when changed |
| `scale {root, kind}` | `key {root, scale}` | lf has six scales. Mjolnir's others are written as the nearest lf scale plus `key.mode` (below) |
| `master.volume` 0..1 | `master` 0–100 | calibrated in ticket 19 so that the same number sounds as loud in both |
| `master.tape`, `.warmth`, `.vinyl` | a `sindri` effect in `effects` (the master's), `params` by the unit's own names | the master's lo-fi is that effect; an older set's three values become its first three knobs |
| `master.space` (room size), `master.pump` | the room bus's reverb `params`; `pump` as extra field `project.pump` (0–100) | pump has no lf equivalent yet |
| the mix chain on the master | a `freya` effect first in `effects` | |
| `song.looping`, whole song | `loop {start, end}` | a 0.4.0 set that loops gets a region over the whole song |
| `song.fade_in`, `song.fade_out` | extra fields `project.fadeIn`, `project.fadeOut` (bars) | |
| `scenes` | `scenes` (extra, below) | |
| — | `markers`, `automation`, `chats`, `sessions`, `instructions`, `inherit`, `metronome` | read into the tree and written back; `metronome` is Mjolnir's own switch too |
| `next_track_id` | extra field `nextTrack`, only when it is more than the highest `t<n>` plus one | the session numbers tracks `t<n>`; a track from Bifrost keeps its own id |
| `mix_genre`, `mix_marks`, `mix_compare_db` | extra fields `mixGenre`, `mixMarks`, `compareGain` (dB) | what *mix it* knows of the song |
| `master.volume` above Bifrost's 100 | `master: 100` and extra field `volume` (0–100, Mjolnir's) | Mjolnir's master goes louder than Bifrost's: the exact value is said beside it |

### Scale names

| Mjolnir | `key.scale` | `key.mode` |
|---|---|---|
| Major, Minor, Dorian, MajorPentatonic, MinorPentatonic, Chromatic | `major`, `minor`, `dorian`, `major pentatonic`, `minor pentatonic`, `chromatic` | absent |
| Lydian, Mixolydian | `major` | `lydian`, `mixolydian` |
| Phrygian, Locrian, HarmonicMinor, MelodicMinor | `minor` | `phrygian`, `locrian`, `harmonic minor`, `melodic minor` |
| Blues | `minor pentatonic` | `blues` |

Reading: `key.mode`, when present and known, wins over `key.scale`.

## Track

| Mjolnir | lf | Notes |
|---|---|---|
| `id: u32` | `id: string` | 0.4.0 ids become `"t<n>"` |
| `name` | `name` | |
| `kind` Drums / Melodic | `kind` `drums` / `melodic` | `audio` tracks are read and played (above); Mjolnir does not make them |
| (the `--id-n` colour) | `hue` | the band's hue (spec: the bands) |
| `mute`, `solo` | `mute`, `solo` | |
| `macros[Volume]` 0..1 | `mix.level` 0–100 | lf squares level to gain; Mjolnir's 0.8 is unity. Calibrated in ticket 19: a table test fixes the curve so a track at lf 65 sounds as in Bifrost |
| `pan` −1..1 | `mix.pan` 0–100 | 50 is the middle |
| `macros[Cutoff]` 0..1 | `mix.tone` 0–100 | lf: a low-pass at `200 · 2^(tone/100 · 6.6)` Hz, open at 100; Mjolnir's cutoff is the same frequency. A cutoff below 200 Hz, which tone cannot say, is written as the nearest tone and extra field `mix.filter` (Mjolnir's 0–100), which wins on reading |
| `macros[Drive]` | `mix.drive` 0–100 | |
| `macros[Delay]` (echo send) | `sends["echo"]` 0–100 | to the echo bus (below). Reading: `sends` to the echo bus, else `mix.space` (Bifrost's fixed echo, the same send). A send Mjolnir changed is written to the bus and `mix.space` set to 0, so it is not heard twice |
| `macros[Reverb]` (room send) | `sends["room"]` 0–100 | the room is a bus (below) |
| `macros[Resonance]`, `macros[Saturation]` | extra fields `mix.resonance`, `mix.saturation` 0–100 | |
| `instrument` | `sound` | below |
| (new) effects | `effects` | pitch shift `loki`, tape echo `draupnir`, lo-fi `sindri`, mix chain `freya`: `plugin: {format: "BIFROST", path: "", class, name}`, `params` by each unit's own knob names, `bypass` |
| `slots: Vec<Option<Pattern>>` | `patterns: Pattern[]` | only loops that exist, in slot order; a pattern's slot is extra field `slot` where it is not its place in the list |
| `scale`, `octave`, `chord_mode`, `humanize` | extra fields `key` (as the project's), `octave`, `chords`, `humanize` | the track's own playing settings |
| `parts` (per-pad levels) | each kit lane's `level`; extra field `parts` (0–100) when a part has no lane to say it (a pad with no notes, a synth's layers) | |
| the mix's lock and marks | extra fields `mixLock: true`, `mixed: {field: value}` | what the mix wrote, to know what the person moved since |

## Sound

| Mjolnir | lf `sound` |
|---|---|
| an instrument program | not yet: Mjolnir's sounds are all still `mjolnir-sounds`' (next row). Bifrost 0.8.0 names a `valkyria` sound by `id` alone (the program's name) and does not use `state` (question 4) |
| a kit (`Drums { kit }`) | `engine: "mjolnir"`, `id: "kit:<Variant>"` (the ids Bifrost already uses), `name` |
| an older sound still played by `mjolnir-sounds` | `engine: "mjolnir"`, `id: "preset:<Variant>"` / `"texture:<Variant>"` / `"macro:<id>"`; a `CustomSynth` or `Macro` patch also as extra field `sound.patch` |
| `CustomKit` | `engine: "mjolnir"`, `id: "kit:custom"`, extra field `sound.pads` (the pads and their names) |
| a sampler sound | `engine: "sampler"`, `id` (the recording, an entry in `recordings` and `audio/<id>.wav`), `from`, `to` (seconds), `root`, `cuts` (hits, in seconds), and Mjolnir's whole sound as `state` (base64 of `{"spec": …}`), which wins on reading |
| grains | `engine: "sampler"` with extra field `sound.mode: "grains"` and the texture's settings in `state` |

`wave`, `tune`, `decay` (the small stand-in synth every build has) are written with the values Bifrost would use for a sound it cannot find (`sine`, 0, 0.4), so a build without the engine still makes a sound.

The four sound knobs are the instrument's macros and live inside `state`; nothing extra is written for them.

## Pattern, lane, note

Mjolnir's `Pattern` holds a flat list of notes with a pitch each. lf's holds lanes.

| Mjolnir | lf | Notes |
|---|---|---|
| (new) `id` | `id` | `"p<n>"` for 0.4.0 loops |
| `name` | `name` | |
| `bars` (1, 2, 4, 8) | `beats` | `bars ×` the meter's quarter notes; lf allows up to eight bars, as Mjolnir does. A pattern whose `beats` is not 1, 2, 4 or 8 bars plays at its length and is not resized |
| `notes` | `lanes[].notes` | grouped by pitch: an instrument lane per pitch (`key: "n<pitch>"`, `label` the note's name, `pitch`); a kit lane per pad (below). Lanes are written in pitch order, kit lanes in pad order. A lane with no notes is written only if the file had it |
| `automation` (the track knobs' moves inside the loop) | extra field `pattern.automation` | `[{param, points: [{tick, value}]}]`, ticks in the file's 48; `param` as lf's automation names where one exists (`tone`, `drive`, `echo`, `level`), else Mjolnir's (`resonance`, `saturation`, `room`) |

**Kit lanes.** lf names eight drums; a Mjolnir kit has sixteen pads. Bifrost's engine already says which pad each drum is (`engine/src/instrument.rs`, `pad()`); that table is copied into `crates/lf`. A lane is written with `pad` (0–15, extra), `label` (the pad's name), and `drum` when the pad is one of the eight. Reading: `pad` wins; a lane with only `drum` goes to that drum's pad. Until Bifrost reads `pad`, the up-to-eight pads without a drum are silent there and kept.

| Mjolnir note | lf note | Notes |
|---|---|---|
| (new) `id` | `id` | |
| `start`, `length` (96 to a quarter) | `start`, `length` (48) | halved, rounded to the nearest; when either was odd, the exact values also as extra field `fine: {start, length, ticks: 96}`. Reading: `fine` wins when its `ticks` is one Mjolnir counts in |
| `pitch` | the lane's `pitch` or pad | |
| `velocity` 0..1 | `level` 1–100 | |
| `chance` 1–100 | `chance` | |
| `repeat` 1–4 | `repeat` | |
| — | `muted` | played as muted; kept |

A lane's own `grid`, `mute`, `solo`, `level`, `pan`: `mute`, `solo` and (for kits) `level` are played; `pan` and `grid` are kept.

## Song

| Mjolnir | lf | Notes |
|---|---|---|
| `SongClip {track, slot, start, bars}` | `Clip {id, trackId, pattern, start, length}` | bars × the meter's quarter notes; a clip of an empty slot as extra field `slot`. A clip from Bifrost off the bar grid, or starting partway into its loop (`offset`), keeps its place in ticks (`fine`) and plays there (ticket 20); `muted` is kept and not heard. Moving such a clip puts it on the bar grid, its offset kept. A clip Mjolnir did not move is written back exactly as it was |
| — | a clip's `audio`, `gain`, `fadeIn`, `fadeOut` | played (above) |

## The room and the echo

Mjolnir's two shared effects are two buses in the file, so that Bifrost plays them:

| Bus | `id` | `effects` |
|---|---|---|
| Room | `room` | one `reverb` (Bifrost's own), `params` from the room's size; the knob names and ranges are read from Bifrost's `engine/src/fx/reverb.rs` in ticket 19 |
| Echo | `echo` | one `draupnir`, `params` the tape echo's own |

A track's room send is `sends.room`, its echo send `sends.echo`. Bifrost's `mix.space` feeds a fixed echo inside its graph, not a bus (question 2), so Mjolnir reads it as the echo send when there is no send to the echo bus, and sets it to 0 when it writes the send. Both buses are written at level 84.5 (unity: `(84.5/100)² · 1.4 ≈ 1`). The master's lo-fi is the `sindri` effect with id `lofi`, last in the project's `effects`.

Reading: a bus with id `room` or whose only effect is a `reverb` is the room; one with id `echo` or whose only effect is a `draupnir` is the echo. The mix Bifrost 0.8.0 plans writes exactly such buses ("Room", "Echo").

Known difference: Bifrost's reverb is not Mjolnir's plate. The room will sound alike, not identical. It is accepted for 0.5.0 and written in the manual.

## Loops grid: `scenes`

```json
"scenes": [
  { "id": "s1", "name": "a", "patterns": { "t1": "p1", "t2": "p4" } },
  { "id": "s2", "name": "b", "patterns": { "t1": "p2" } }
]
```

One per section, in order; `patterns` says which pattern of each track sits in that row. Where a row holds an empty slot, or a pattern whose place `patterns` cannot say, the extra field `slots` (`{trackId: slot | null}`) says it, and wins on reading. A track or pattern that no longer exists is dropped on reading.

A section's chords (a ready-made loop of harmony kept in it) are the extra field `chords` on its scene: `{"mode": "major" | "minor", "bars": ["I", "V", "vi", "IV"]}`, degrees counted on the major scale from the tonic as the loop library writes them, one entry a bar (`"I V"` is two chords in a bar), so they follow the song's key. A scene written with them is written even when its slots alone would not need it.

A project with no `scenes` (made in Bifrost): the grid is built when it opens. Markers give the rows where there are any (a row per section, holding for each track the pattern its first clip in that section plays, and, where a track plays nothing in the section, an empty slot of the row's own: its row's slot when free, else the first no row uses); otherwise the n-th pattern of each track goes to row n. Patterns that fit in no row are still in the track and reachable from the timeline. Launching a row plays what the row says, and the loops face draws each row from the row's own slots: a loop that runs through two sections is in both rows, one loop (what is done to it in one row is done in both). Opened and saved with no change, the built grid is not written.

## Old sets

`.mjolnir`, `.yggdrasil`, `.tinydaw`, `.json` (`ProjectFile {format: "yggdrasil/1", project, samples}`): the project is read with 0.4.0's reader, converted by the tables above (ids made, sounds mapped, base64 samples become recordings), and from then on it is an lf project. Nothing writes the old form.

## Proposed to Bifrost as `lf/1.1`

Additions only; a `lf/1.0` reader ignores and keeps them.

| Field | On | Meaning |
|---|---|---|
| `scenes` | project | the loops grid (above) |
| `pump` | project | 0–100: how much everything makes room for the kick |
| `fadeIn`, `fadeOut` | project | bars the song comes in and goes out over |
| `key.mode` | project, track | a finer scale name than `scale` |
| `mix.resonance`, `mix.saturation` | track | 0–100 |
| `key`, `octave`, `chords`, `humanize` | track | the track's playing settings |
| `mixLock`, `mixed` | track | the mix's lock and what it wrote |
| `automation` | pattern | values that move inside a pattern |
| `pad` | lane | which of a kit's sixteen pads |
| `fine` | note | time finer than the file's ticks |
| `sound.patch`, `sound.pads`, `sound.mode` | sound | Mjolnir's older synth patch, a custom kit, grains |
| `slots` | scene | the slot of each track in the row, where `patterns` cannot say it |
| `chords` | scene | the section's chords, `{mode, bars}`: what the loops kept in it are played over |
| `slot` | pattern, clip | a pattern's slot in the grid; a clip of an empty slot |
| `mix.filter`, `parts` | track | a cutoff below what `tone` says; part levels no lane says |
| `nextTrack`, `volume`, `mixGenre`, `mixMarks`, `compareGain` | project | the session's numbering, Mjolnir's master past Bifrost's 100, what *mix it* knows |

The one that matters to a person is `pad`: without it Bifrost plays only eight pads of a sixteen-pad kit.

## Questions ticket 19 answered by reading Bifrost's code

Read at Bifrost `e7e28dc` (0.8.0, `main`): `engine/src/graph.rs`, `engine/src/fx/reverb.rs`, `engine/src/instrument.rs`, `lib/bifrost/model.ts`, `lib/bifrost/lf.ts`, `lib/bifrost/mixing.ts`.

1. **Gains and tone.** A track's gain is `(level/100)² · 1.4` (`Strip::aim` in `graph.rs`), which is Mjolnir's `volume² · 1.4`: `level = volume × 100`, so lf 65 is Mjolnir 0.65 and sounds the same. The master is `(master/100)²`; Mjolnir's is `volume² · 1.5`, so `master = 100 · volume · √1.5` (Mjolnir's default 0.8 is lf 97.98; Bifrost's default 80 is Mjolnir 0.653). Mjolnir's master can go past Bifrost's 100: it writes 100 and its own value as `volume`. `mix.tone` is a low-pass at `200 · 2^(tone/100 · 6.6)` Hz, open at 100; Mjolnir's cutoff (`30 · (20000/30)^v` Hz) is set to the same frequency, and tone 100 is cutoff 1.0 (open). The table test is `levels_tones_and_the_master_mean_the_same_loudness_on_both_sides` in `crates/engine/tests/lf.rs`.
2. **`mix.space`** feeds a fixed echo inside Bifrost's graph, not a bus: `send = space/100 · 0.6`. Bifrost 0.8.0's own mix writes a Room (reverb) bus and an Echo (`draupnir`) bus with sends and sets `space` to 0. Mjolnir does the same (above).
3. **The reverb** (`fx/reverb.rs`): Size 0–1 (0.5), Decay 0.2–20 s (2.5), Pre delay 0–250 ms (20), Damping 0–1 (0.5), Width 0–1 (1), Mix 0–1 (0.3); `params` are keyed by the name in lower case with `_` for spaces: `size`, `decay`, `pre_delay`, `damping`, `width`, `mix`. Mjolnir writes the room's size and its own decay, pre delay and damping for it, and `mix: 1` (a bus is all wet).
4. **`sound.state` for `valkyria`**: Bifrost 0.8.0 does not read it. A `valkyria` sound is named by its `id` (the program's name, e.g. "Soft Felt") and built by `Valkyria::new(id)`; Mjolnir's `engine: "mjolnir"` ids (`kit:<Kit>`, `preset:<Preset>`, `texture:<Texture>`, `macro:<id>`) are played there by Valkyria's sample section. Mjolnir writes those ids (its sounds are not Valkyria programs yet) and `state` only for its sampler sounds, which Bifrost keeps.
5. **A kit lane with no `drum`** is kept: Bifrost's `migrate` rewrites only the melodic lanes it widens, and its engine leaves a lane with neither `drum` nor `pitch` silent. The pad table (kick 0, snare 1, clap 2, hat 3, open 4, tom 5, rim 8, perc 9) is `DRUMS` in `crates/engine/src/lf.rs`. Tested by the fixtures test and by Bifrost's own reader on Mjolnir's files.

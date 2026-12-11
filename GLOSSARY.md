# Bifrost Pocket

Bifrost Pocket is Bifrost's sketchbook: a person makes a beat and a song from loops, on a phone, in a browser or on a desktop. Bifrost is its sibling, the workstation. This page fixes the words; where Bifrost's `GLOSSARY.md` has the same thing under another name, both are given, because the two apps share one file.

## Language

### The products

**Bifrost Pocket**:
The app, Bifrost's sketchbook (it grew out of Mjolnir, an app of its own). `bifrost pocket` in its own corner, 🌈 with its name in writing.

**Bifrost**:
lofisons' desktop workstation, with an assistant. It defines the **Project file**; Bifrost Pocket reads and writes it.
_Avoid_: Odín (its name before 0.7.0)

### The song

**Project**:
One song and everything that belongs to it. In the interface it was a *set* up to 0.4.0 and is a *project* from 0.5.0, as in Bifrost. The fourth face keeps the name **set**.
_Avoid_: Set (for the thing saved), session, song file

**Track**:
One voice of the project: a kit (drums), an instrument (melodic), or, in a project that came from Bifrost, audio.

**Loop**:
What a cell of the loops grid holds: a short piece of notes for one track, one to eight bars, that repeats. In the code and in the file it is a **Pattern**, Bifrost's word.
_Avoid_: Clip (that is a place on the timeline), slot (the cell's position, in old code)

**Ready-made loop**:
A piece from the app's library (a beat, a bass line, chords, an arp, a lead), outside any project, that is placed into a **Loop** in the song's key. Bifrost calls these *loops* and the thing in a track a *pattern*; in Bifrost Pocket's interface the library's are always "ready-made" or reached through *start from a loop*.

**Section**:
A row of the loops grid, lettered a to h: the loop each track plays in one part of the song. In the code, a **Scene**. A section can have **chords** (the section's chords), set by a ready-made loop of harmony kept in it: the bass lines, chords and arps kept after it are played over them.

**Clip**:
A stretch of the timeline on one track that plays a loop (or, from Bifrost, a recording).

**Recording**:
A piece of audio the project owns: what a sampler sound plays, or an audio clip from Bifrost.
_Avoid_: Sample (say *recording* for the audio and *sampler* for what plays it)

**Key**:
The song's home note and scale. Every playing surface and every ready-made loop is in it.

### Sound

**Sound**:
What a track plays with. For an instrument, a **Program** of the one built-in instrument, with the track's own changes; for a kit, a kit.
_Avoid_: Preset, patch (in the interface)

**Shelf**:
A group of sounds by what they are: pianos, organs, keys, bass, pads, leads, plucks, layers, fx, kits, chops, yours.

**Sound knobs**:
The four knobs each sound shows, named for what is heard.

**Track knobs**:
The seven every track has: filter, resonance, drive, saturation, room, echo, volume. Their moves can be recorded into a loop.

**Sampler**:
The sound that plays a **Recording**: across the keys, as one shot, as hits on pads, or as grains.

**Effect**:
Something a track's sound, or the whole song, passes through: pitch shift, tape echo, lo-fi, mix chain.

**Room** / **Echo**:
The two effects every track can send to: one reverb and one tape echo for the whole song.

**Punch effects**:
The eight effects over the whole song that sound only while held.

### Mixing

**Mix it**:
The one action that sets every track's mix chain, level, place and sends, the room, and the master's loudness, for a **Genre**.

**Mix chain**:
The effect the mix puts on a track and on the master: EQ, compressor, drive, width.

**Lock**:
A strip's key that makes *mix it* leave its track as it is.

**Part**:
What a track is in the mix: kick, bass, keys, pad, lead… Decided from its sound, its name, or how it sounds.
_Avoid_: Role (the code's word)

**Compare**:
Hearing the song without what the mix did, at the same loudness.

### Learning

**Hint**:
One line that says what a control does.

**Lesson**:
A small project and a few **Steps**, done by playing.

**Style**:
A starting point offered by *start a beat*: a tempo, a kit and a beat.

### The window

**Face**:
One of the four views along the top: loops, timeline, mix, set.

**Screen**:
The strip under the top bar that draws the sound and shows tempo, key and position.

**Foot**:
The line at the bottom: the hint line, `?`, `fx`, `rec`, `play`.

**Sheet**:
A panel that opens over a face and closes with a touch outside it.

**Part of the interface**:
Any element carrying a `data-pocket` name.

### Files and hosts

**Project file**:
One file ending in `.lf` that holds a whole project, its recordings included. The only thing Bifrost Pocket saves.
_Avoid_: Set file, `.mjolnir` (read only, from before 0.5.0)

**Send to bifrost**:
Handing a sketch to Bifrost: on a desktop, its **Project file** written into Bifrost's projects folder and opened in Bifrost when it is installed; on a phone or in a browser, the project saved as a `.lf` to open there. The project in Bifrost Pocket stays as it was (plans/adr/0009).
_Avoid_: export to Bifrost, sync

**Library**:
The projects kept by the app: in the browser's or phone's storage, or the folder of `.lf` files on a desktop.

**Recovery copy**:
What the desktop app writes beside a file a moment after each change, so that unsaved work survives a crash.

**Host**:
What runs the one web app: a browser (installed or not), the desktop shell, the Android shell.

**Action**:
One named thing that can be done to the project, as JSON in and JSON out. The interface and the tests come through the same door.

**Controller layout**:
Which control of a MIDI controller drives which part of the interface.

**band**: one of the seven colours a track can have, taken from the icon's crayons (cobalt, periwinkle, lilac, ember, orange, yellow, green). A track keeps its band as a hue; new tracks take them in turn. Everything that is not a track's own is black and white.

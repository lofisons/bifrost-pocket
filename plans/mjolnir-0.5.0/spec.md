# Mjolnir 0.5.0

**Status:** ready-for-agent
**Tickets:** `issues/` beside this file, worked in number order along their blocking edges.
**Read first:** `AGENTS.md`, `GLOSSARY.md`, `plans/adr/`, the three documents beside this one ([`lf-mapping.md`](lf-mapping.md), [`sources.md`](sources.md), [`lessons.md`](lessons.md)), and https://github.com/lofisons/audio-ui-implementations for anything drawn.
**Written against:** `dev` at `6ef867c` (0.4.0 and the unreleased agent door). `main` is still 0.3.0: the work starts from `dev`.

This is a specification. Nothing in it is built yet.

## Where Mjolnir stands

lofisons makes two music apps. **Bifrost** (Odín until 0.7.0) is the workstation: a desktop DAW with an assistant, plugins, audio takes and a full mixer. **Mjolnir** is the sketchbook: the same song on a phone, in a browser or on a desktop, made fast and without having to know music. GarageBand beside Logic; Ableton Note beside Live.

So Mjolnir 0.5.0 does less than Bifrost on purpose, does it with fewer steps, and shares one file with it: a song started in either opens in the other.

## Problem Statement

People who tried Mjolnir asked three things: *can I use it if I don't know music? does it work well on my phone? can I change the sounds?* Today the honest answers are "partly", "yes" and "only if you already know synthesis".

1. **Nothing teaches, and nothing starts you off.** A new person gets an empty grid, four beats to start from, and a help sheet of key bindings. There is no way to learn what a bar, a key or a chord is by doing it, and no word of explanation on any control.
2. **Changing a sound is all or nothing.** A track's sound is seven track knobs plus, for a synth, every parameter of a ten-engine synth. There is no middle: a few knobs named for what you hear.
3. **Mixing is by ear only.** The mix face has faders, pans, two sends and a master. A beginner has no idea where to put any of them; an expert sketching fast does not want to.
4. **The parts lofisons already built are somewhere else.** The mixing helper, the tuner, the sampler, the pitch shifter, the tape echo, the lo-fi unit and the instrument with pianos, organs and a full synth all exist as separate products with separate names. Mjolnir has none of them, and its own sounds are a second, overlapping catalogue of the instrument's.
5. **A set is not a project.** Mjolnir saves `.mjolnir` (JSON with base64 audio); Bifrost saves `.lf`. Neither opens the other's, so a sketch can't be finished in Bifrost and a Bifrost song can't be carried on a phone.
6. **Mjolnir carries two things that belong to Bifrost or to nobody.** An agent door (an MCP server, an Agent menu, a stdio binary) and a VST 3 build. Assistants are what Bifrost is for; the instrument inside a DAW is not what Mjolnir is for.
7. **It does not look like its family.** Mjolnir is drawn with VSGARD (Paper Mono, ink or paper, a lettered plate for an icon); lofisons apps are now drawn with audio/ui on one theme, with a crayon icon cut to a squircle and colours taken from that icon.
8. **The desktop app is a web page in a window.** It has no Save, no file it is bound to, no recovery after a crash, no notice of a new version, and its tests never touch the real window.
9. **A hardware groovebox can't drive it properly.** MIDI routing is fixed to one controller's factory layout; nothing can be learned, so an M-VAVE FM-1 (or anything else) plays notes and nothing more.

## Solution

Mjolnir 0.5.0, on the web, as a desktop app and on Android alike:

1. **Starts you with sound and teaches by playing.** The first screen offers *start a beat* (pick a style, hear a beat at once), *listen first* and *learn*. A library of 226 ready-made loops (drums, bass, chords, arps, leads, in thirty genres) is placed in the song's key and tempo with one touch. Lessons are small sets with a few steps each, done by playing. Every control explains itself on a hint line.
2. **Has one instrument, with four knobs per sound.** Every melodic sound is a program of one built-in instrument (pianos, organs, a wavetable synth, and the sampled and synthesised sounds Mjolnir had). Each sound shows four knobs named for what they do; everything else is one touch further in.
3. **Mixes the song for you.** One key on the mix face sets every track's tone, level and place, the room, and the master's loudness for a chosen genre, as ordinary faders and knobs you can then move, and as one step of undo. A loudness meter, plain notes on what to fix, and a key to compare with the untouched sound.
4. **Has the tools built in, each under the name of what it does:** a tuner, a sampler, pitch shift, tape echo and lo-fi. No product names anywhere in the interface.
5. **Saves a project file, `.lf`, the same one Bifrost saves.** A song goes back and forth. Mjolnir plays what it can, says plainly what it can't, and never drops what it doesn't understand.
6. **Is only an instrument.** The agent door and the VST 3 build are removed.
7. **Looks like its family:** audio/ui in the lofisons theme, light and dark from the system, a hammer in crayon cut to a squircle, and track colours taken from it.
8. **Is a proper desktop app:** Save and Save As on a file, an unsaved mark, a recovery copy, opening `.lf` from the system, a notice when a new version is out.
9. **Learns any controller,** and comes with a layout for the M-VAVE FM-1 running Sloop.

The measure of the whole release: *a person who has never made music finishes an eight-bar beat with drums, bass and chords in under five minutes on a phone, and a producer sketches the same idea in under one.*

## Design rules

These decide every question the stories below don't.

1. **Sound on the first touch.** No screen is silent after one tap. Choosing is hearing: a sound, a loop, a style is auditioned by the tap that picks it.
2. **Nothing sounds wrong by default.** Keys, pads, the roll and every ready-made loop are in the song's key. Leaving the key is possible, and deliberate.
3. **One screen, one job.** What is not the job of the screen is one touch further in, never on it. Adding a feature removes something from a first-level screen or goes a level down.
4. **Nothing stops the music.** Choosing a sound, placing a loop, opening a sheet, mixing: all while it plays.
5. **Every change can be taken back, and says what it was.** One gesture is one step of undo; undo names what it undid.
6. **Words a person without music training understands.** "louder", "brighter", "room", not "gain", "cutoff", "send". The musician's word is in the hint.
7. **The phone is the first screen.** Every story holds at 360 × 740 with a thumb. The desktop gets more room, not more features.
8. **No scores.** No points, streaks, badges or locked content. The game is that it sounds good quickly.
9. **Named by what it does.** No product name of another lofisons project appears in the interface, the manual, the site or an error. Bifrost is named only where it is the sibling app ("opens in Bifrost").

## User Stories

### Starting

1. As a beginner, I want the first screen to offer *start a beat*, *listen first* and *learn*, so that I know what to do in the first second.
2. As a beginner, I want *start a beat* to ask only for a style (lo-fi, boom bap, trap, house, pop, rock…) and give me a kit, a tempo and a beat already playing, so that I begin from music, not from an empty grid.
3. As a producer, I want *start a beat* to have *empty* as its first choice, so that I am not slowed down.
4. As a person, I want every ready-made thing I start from to be mine to change at once, as ordinary notes, so that nothing is a locked preset.

### Ready-made loops

5. As a beginner, I want to fill an empty loop from a shelf of ready-made ones that fit the track (beats for a kit; bass lines, chords, arps or leads for an instrument), so that I can build a song from parts.
6. As a person, I want a ready-made loop to play in my song's key, tempo and meter when I audition it and when I keep it, so that it always fits.
7. As a person, I want to browse them by genre, and by what they are (main, fill, variation, intro), and to find one by typing, so that the shelf of 226 is not a list of 226.
8. As a person, I want a tap to audition a loop with my track's own sound while the song plays, another tap on *keep* to write it, and *next* to try another like it, so that choosing is listening.
9. As a person, I want a kept loop to be ordinary notes I can edit, so that it is a start, not an end.
10. As a person, I want chords and bass lines from the shelf to agree with each other when I pick them for the same section, so that parts chosen separately sound like one song.
11. As a producer, I want the four beats and five hat lines I had under *edit* still there, on the same shelf, so that nothing is lost.

### Learning

12. As a beginner, I want lessons I do by playing in a real small set, each a few steps long, so that I learn by making something.
13. As a beginner, I want a lesson step to point at the one control it is about, tell me in a line or two what to do, and notice by itself when I have done it, so that I never wonder whether I did it right.
14. As a beginner, I want to leave a lesson at any moment and keep what I made as my own set, so that a lesson is never wasted.
15. As a beginner, I want to see which lessons I have done and take any of them in any order, so that I learn what I need.
16. As a person, I want every control to say what it does in a short line when I point at it or hold it, so that I can explore without fear.
17. As a beginner, I want music words (bar, beat, tempo, key, scale, chord, swing, loop, section) explained in a sentence where they appear, so that the app teaches its own vocabulary.
18. As a producer, I want none of this in my way: no tour I must finish, no hint that covers my work, so that the app stays fast.
19. As a Spanish speaker, I want lessons, hints and words in Spanish, so that I learn in my language.

### Sounds

20. As a person, I want one shelf of sounds by what they are (pianos, organs, keys, bass, pads, leads, plucks, layers; kits and chops for drums; and *yours*), with no maker's name on any, so that I choose by ear.
21. As a person, I want pressing a sound to play it and put it on the track with the shelf still open, and the arrows to try the next, so that I can audition ten sounds in ten seconds.
22. As a beginner, I want each sound to show four knobs named for what they do to it, so that I can make a sound mine without knowing synthesis.
23. As a person, I want two of those knobs on a pad I can drag a finger across, so that shaping a sound is a gesture.
24. As a producer, I want *more* to open everything the instrument has (its sections, effects, envelopes, modulation and wavetables), so that there is no ceiling.
25. As a person, I want what I change in a sound kept with the track, in the project, and undoable, so that my sound is part of my song.
26. As a person, I want to keep a sound I made under a name and use it in another song, so that I build my own shelf.
27. As a person who made sets before 0.5.0, I want them to open and sound the same, so that the update costs me nothing.
28. As a person on a phone, I want a song with eight instrument tracks and a kit to play without crackle, so that the bigger instrument does not cost me the app.

### The sampler

29. As a person, I want to turn a file or a microphone recording into a sound I play across the keys from a root note, with a loop and a crossfade, so that a held note sustains.
30. As a person, I want one-shot mode (a key plays the whole part as it is) and hits mode (every hit found in the sound on its own pad), so that a recording becomes a kit.
31. As a person, I want to set where it starts and ends (snapping to quiet points), its attack, release, tuning, reverse and normalise, so that I shape a sample without leaving the app.
32. As a person, I want to keep a part of a recording, or every hit, as files, so that I can use them elsewhere.
33. As a person, I want playing a recording as grains to stay, so that what I had is still there.

### Effects

34. As a person, I want to add pitch shift, tape echo or lo-fi to a track and to the whole song, each with a handful of knobs, so that I can colour a part.
35. As a person, I want the song's echo to follow the tempo (a quarter, a dotted eighth…) and to bounce left and right if I say so, so that it sits in the beat.
36. As a person, I want the master's tape, warmth and vinyl to gain *crush*, *age* and *width*, so that the whole lo-fi unit is one place.
37. As a person, I want the eight punch effects to stay exactly as they are.

### Mixing

38. As a beginner, I want one key, *mix it*, that makes my song sound balanced for the genre I choose, so that I get a finished-sounding beat without knowing how to mix.
39. As a person, I want it to know what each track is (kick, bass, keys, pad, lead…) from its sound, so that I am asked nothing but the genre.
40. As a person, I want everything it did to be the ordinary faders, pans, room, echo and knobs of the mix face, and one step of undo, so that I can change any of it or take it all back.
41. As a person, I want to mix again after changing the song and keep what I had moved by hand, so that my choices are respected.
42. As a person, I want to lock a track so the mix leaves it alone.
43. As a person, I want to see how loud my song is (one number, and whether it clips), so that I know it will sit beside other music.
44. As a person, I want short notes on what is wrong ("the bass is clipping → lower it", "too quiet for trap → mix it again"), so that I know what to fix.
45. As a person, I want to hold *compare* and hear the song without what the mix did, at the same loudness, so that I judge the mix and not the volume.
46. As a producer, I want each track's tone shaped by a chain I can open (four bands, a compressor, drive, width), so that I can correct what the mix chose.

### Tuner

47. As a guitarist or bassist, I want a tuner that listens to the microphone and shows the string and how far off I am, so that I tune before I record.
48. As a player, I want the tunings for guitar (6 and 7 strings, the drops), bass (4, 5, 6) and ukulele, and A4 from 430 to 450 Hz, so that it fits my instrument.
49. As a player, I want it to play the note to tune against, so that I can tune by ear.

### Project files

50. As a person, I want a song to be one `.lf` file holding everything, its recordings too, so that I can send it or carry it.
51. As a person who uses both apps, I want a project saved by Bifrost to open in Mjolnir and one saved by Mjolnir to open in Bifrost, so that I sketch on a phone and finish at a desk.
52. As a person, I want Mjolnir to tell me, when I open a project, what it has that Mjolnir can't play (plugins, takes, an effect it lacks), so that I am not surprised by silence.
53. As a person, I want everything Mjolnir can't play to still be in the file when I save, so that going through Mjolnir never damages a Bifrost project.
54. As a person, I want the loops grid I built in Mjolnir to still be there after the project has been through Bifrost, so that the round trip keeps my way of working.
55. As a person with `.mjolnir` and `.yggdrasil` files, I want them to open, and my sets kept in the app to be carried over by themselves, so that nothing I made is lost.
56. As a person on the web or a phone, I want my songs kept on the device without my saving, and *save a copy* to hand me the `.lf`, so that the app is as carefree as before.
57. As a person, I want a `.lf` file opened from the system (a double click, a share, a tap in a file manager) to open in Mjolnir, on each platform.

### The desktop app

58. As a person on a desktop, I want Save (ctrl s) and Save As (ctrl shift s) on a file I choose, a mark when there are unsaved changes, and to be asked before closing, so that a file holds what I chose to put in it.
59. As a person, I want unsaved work back after a crash, so that explicit saving costs me nothing.
60. As a person, I want to be told when a newer version is out, with a link, and nothing downloaded by itself.
61. As a person, I want the set face to list the projects in my folder and the files I opened lately.

### Controllers

62. As a person with any MIDI controller, I want to hold a control on screen, choose *learn*, and move a knob or press a pad to bind it, so that my hardware drives the app.
63. As a person, I want bindings kept per controller and a way to clear them.
64. As a person with an M-VAVE FM-1 running Sloop, I want Mjolnir to recognise it and have its pads and knobs already bound, so that it works when I plug it in.
65. As a person on Android, I want a controller on USB or Bluetooth to work, so that the phone is a real instrument.

### Look and identity

66. As a person, I want Mjolnir's icon to be the hammer, cut to the same squircle on every system.
67. As a person, I want light and dark to follow my system from the first frame.
68. As a person, I want each track to have a colour of its own from the icon's palette, and the rest of the interface in black and white, so that colour always tells me which track.
69. As a person on a phone, I want every control big enough for a thumb and no text too small to read.
70. As a person, I want knobs and faders that fine-adjust, reset on a double click and take a typed value, so that they behave as in any music app.

### Removed

71. As a person, I want the app to do one thing; I do not expect an assistant in it or a plugin of it.
72. As a developer, I want no code, build step, document or page left that speaks of the agent door or the VST 3.

### Upkeep

73. As a developer, I want the code that came from other lofisons projects to live in this tree, named and credited in one file, so that those repositories can be retired.
74. As a developer, I want one command per kind of check (the engine, the types, the built app in a browser, the real desktop window), and no GitHub Actions.
75. As a person, I want the manual, the site, the README and the changelog to describe 0.5.0.

## Implementation Decisions

### Names

- In the interface, the manual, the site, error text and action descriptions, things are named by what they do: **mix it** / **mix chain**, **tuner**, **sampler**, **pitch shift**, **tape echo**, **lo-fi**, and simply **sounds** for the instrument's programs. The names Freya, Volundr, Valkyria, Heimdall, Muninn, Loki, Draupnir, Sindri, Bragi and VSGARD do not appear outside `crates/vendor/README.md`, `SAMPLES.md` (credits), this plan and past changelog entries.
- Identifiers that travel in a `.lf` do not change, because Bifrost reads them: an effect's `class` (`loki`, `draupnir`, `sindri`, `freya`) and a sound's `engine` (`valkyria`, `mjolnir`, `sampler`). Vendored crates keep their crate names.
- The app is `mjolnir` (lowercase) in its corner, **Mjolnir** as a name in windows and installers, 🔨 in writing.

### What is removed (ticket 02)

- `crates/plugin`, `scripts/build-vst3.sh`, the VST 3 lines of `scripts/release.sh`, `INSTALL.md`, `README.md`, `site/index.html` and `guide/ARCHITECTURE.md`.
- `crates/mcp`, `crates/app/src/mcp.rs`, `crates/app/tests/mcp.rs`, the `Mcp` action, `window.mjolnirMcp`, `agent()` in the UI state, the Agent menu and the HTTP server of `desktop/main.cjs` (and `agent.json`), `guide/AGENTS.md`, the agent-messages Playwright test, the "Unreleased" changelog entry about it (replaced by one line under 0.5.0 saying it was removed).
- What stays: the one door (`crates/app`, JSON actions) and a script global `window.mjolnir` (`actions`, `run(name, args)`, and what a test reads), because the app's own interface and tests go through it. It is not registered with WebMCP and no server offers it. This is the one place Mjolnir departs from the lofisons standard ("the app as tools for an agent"); ADR 0003 says why.
- The skills and `AGENTS.md` for the *coding* agent are development tooling, not a feature, and stay.

### Vendored code (tickets 08, 09; [`sources.md`](sources.md) has the inventory)

- `crates/vendor/` holds copies of: `valkyria-engine` (the instrument), `freya-engine` (mixing), `lazy-core` (shared DSP), `heimdall` (tuner), `muninn` (sampler), `loki` (pitch shift), `draupnir` (tape echo), `sindri` (lo-fi). Each with its tests, its Cargo.toml made standalone, and a row in `crates/vendor/README.md` (crate, from, revision, licence). All are MIT, © lofisons; the piano recordings are CC0. They become Mjolnir's to edit: the upstream repositories are being retired.
- Not taken: every plugin wrapper, editor, standalone app, installer, CLI and MCP server of those projects; `lazy-vst3`, `lazy-clap`, `lazy-ui`, `volundr-ui`, `volundr-vst3`, `volundr-cli`, `valkyria-ui`, `valkyria-editor`, `valkyria-plugin`, `valkyria-app`, `valkyria-mcp`, `freya-app`, `freya-web`, `freya-mcp`, `freya-plugin`; and everything of Volundr's own `mjolnir*` crates. Bragi exists only as a spec; what it describes (a felt piano and keys) is the instrument's piano section, so nothing is ported.
- **The cycle.** `valkyria-engine` depends on `mjolnir-engine` for its sample section (the kits and sounds Mjolnir already has). Mjolnir's engine will depend on the instrument. So `mjolnir-engine` is split first (ticket 08): a new crate `crates/sounds` (`mjolnir-sounds`) takes the sound makers and their data (`instruments.rs`, `macro_synth.rs`, `granular.rs`, `piano.rs`, `sampling.rs`, `sound.rs`, `library.rs`, `dsp.rs`, the sound enums of `model.rs`, `assets/`), and `crates/engine` keeps the project, the sequencer, the controller, the mix and export. The vendored instrument's `mjolnir` feature points at `mjolnir-sounds`. No behaviour changes in that ticket: every engine test passes unchanged.
- Everything vendored builds for `wasm32-unknown-unknown` and is real-time safe where it runs on the audio path. Known work: the instrument's `Service` is driven by `tick()` from the control side (no thread in wasm); the tuner's `process` allocates (it parses its tunings table every block) and is fixed to parse once; the sampler's `Sample::open` and WAV writer use files and take bytes instead. The no-allocation test of `crates/engine/tests/realtime.rs` covers every new processor.
- The vendored crates use only `std` and each other; no new third-party crate enters the audio path.

### The instrument (tickets 10, 11)

- **Every melodic track plays one instance of the instrument.** A sound is a program: the instrument's state (`state_json`), which the track keeps whole.
- **Drum tracks keep the kit player**, which is the same code the instrument's sample section runs. Kits need per-pad levels, custom kits and sliced recordings, which belong to the track, not to a program.
- **The shelf** (`Sound.svelte`): one list by kind, no maker, no suffix.

  | Shelf | What is on it |
  |---|---|
  | pianos | the instrument's Piano programs, and Soft piano, Music box, Harp |
  | organs | its Organ programs, and Quiet organ |
  | keys | its Keys programs, and tine, cold bell, dark bell, bowl, kalimba, nylon, dust keys |
  | bass | its Bass programs, and the subs, Contrabass, FM bass, String bass, Low swarm, Sub organ |
  | pads | its Pad programs, and Strings, Tape pad, Night strings, hollow, Fog choir, glass organ, swarm, bowed glass, wind, drift table, the airs |
  | leads | its Lead programs, and Flute, whistle, sine lead, vox lead, reed, saw lead, the sampled leads |
  | plucks | its Pluck programs |
  | layers | its Layer and Split programs |
  | fx | its FX programs |
  | kits, chops | the seven kits (drum tracks) |
  | yours | sounds kept by the person, and sampler sounds |

  A sound that the instrument lists twice (its five programs that repeat a library sound) appears once. `Init` and `Init Synth` are under *more → start from nothing*, not on a shelf. The exact assignment is a data file, `crates/sounds/shelf.json`, checked by a test: every program and library sound is on exactly one shelf.
- **Old sounds.** A 0.4.0 track's `InstrumentSpec` maps to the program that plays the same sound through the instrument's sample section (`preset:*`, `texture:*`, `macro:*`); a render of each before and after is compared (same samples within rounding, after the section's −6 dB pad is compensated in the program). Sounds the instrument does not carry (the eleven older synth presets, `CustomSynth`, the textures Cloud, Glass and Session air, the four older kits) keep loading through the players in `mjolnir-sounds`, as they do today; they are not on the shelf.
- **Cost.** The instrument is far larger than what a track played before. Budget, measured in the wasm build by a benchmark kept in the tree (`cargo run --release -p mjolnir-engine --example bench`, and a page that times the worklet): a kit plus eight instrument tracks each holding four notes, with the shared room and echo, uses under 50 % of one audio callback's time on the reference phone (a mid-range Android of 2022; the ticket names the device it measured on) and under 15 % on a desktop. A section that is off costs nothing; a program's own reverb is bypassed when its track sends to the shared room (the room is one, as design rule 3 of mixing says below). If the budget is missed: polyphony per track is capped (synth 8, piano 16 on a phone), then the instrument's effects are limited to two per track on a phone. The ticket reports the numbers either way.
- **Size.** The piano's recordings (8.0 MB packed) are not in the wasm module. They are a separate file fetched the first time a piano program is chosen, decoded off the audio path, cached for offline use (the service worker precaches it once the app is installed; the desktop and Android packages carry it). Until it is ready a piano track is silent and its name shows a small "loading". The wasm module stays near its present size.
- **Four knobs per sound (ticket 11).** Each program names up to four knobs, each a word for what is heard: from *brightness*, *body*, *bite*, *movement*, *space*, *width*, *attack*, *tail*, *wobble*, *air*, *weight*, *drive*. They are the instrument's four macros with routes set per program in a data file (`crates/sounds/knobs.json`: program → for each macro its word and its routes), because the instrument's own macros have no names and most programs use only one. Every program on a shelf gets all four. The first two also sit on an XY pad.
- **More.** Under the four knobs, *more* opens the whole instrument in pages (the four sections, effects, envelopes and LFOs, the mod matrix, wavetables), drawn from the instrument's own parameter list (`params::defs()`: name, group, range, unit, options), so a new parameter appears without new interface code. The seven track knobs (filter, resonance, drive, saturation, room, echo, volume) move to the track's strip on the mix face and stay recordable into a loop.
- **Kept sounds.** *keep as…* saves the instrument's state under a name on the *yours* shelf (in the app's storage; on a desktop also as a file in the library folder), usable in any project. A track always carries its own state, so a project never depends on the shelf.

### The sampler (ticket 12)

- The vendored sampler replaces `SampleMelodic` and `SampleKit` for new sounds; the granular player stays as the mode *grains*.
- Modes: **keys** (root, loop on/off with a crossfade), **one shot**, **hits** (from pad 1, found by the vendored hit detection), **grains**. Start and end snap to zero crossings (hold shift, or a switch on touch, to place freely); attack, release, pitch, fine, reverse, normalise, volume.
- Sources: a file (WAV; and what the browser decodes: MP3, FLAC, OGG, M4A) or the microphone, up to 60 seconds (20 before).
- Drawn with audio/ui's waveform, with handles for start, end and loop, and the hits marked.
- *keep part as file* writes the chosen part as a WAV; *keep hits as files* writes one per hit, as one zip. On every host this is a download (Android: into Downloads/Mjolnir).
- A sampler sound's audio is a recording of the project (`audio/<id>.wav` in the `.lf`), and its settings are the fields lf already has plus the sampler's own state.

### Effects (ticket 13)

- A track, and the master, has an ordered list of effects, as in the project file. Mjolnir offers three to add: **pitch shift**, **tape echo**, **lo-fi**; the mix adds a fourth, the **mix chain**. The interface allows up to three per track and shows them as rows on the track's sound page (*fx*), each opening its knobs. More than three in a file are played and shown.
- **The shared echo** (`space.rs`) becomes the vendored tape echo: time or a note value following the tempo, feedback, tone, wobble, drive, ping pong. The master's *echo* controls on the mix face are those. The track's echo send is unchanged.
- **The master's lo-fi** is the vendored unit (it is the same bus Mjolnir's master already ends in): tape, warmth and vinyl as today, plus crush, age and width. The limiter stays last.
- The room (the plate reverb) and the pump are unchanged. The punch strip is unchanged.

### Mixing (tickets 14, 15, 16)

- Built on the vendored mixing engine (`auto`, `analysis`, `presets`, `mixer`, `dsp`): its arithmetic is used as it is. Nothing new is invented.
- **Loudness and notes (14).** The master shows integrated and short-term loudness (LUFS, BS.1770, gated) and true peak, measured in the engine; one line under the master: "−14.2 LUFS · peak −1.0". *notes* lists what the analysis found, each as "what → what to try": per track (silent, clipping, out of phase, wide lows, rumble) and for the song (far from the genre's loudness, over the ceiling, crushed, mono, balance of the six bands against the genre's).
- **Mix it (15).** One key at the top of the mix face. It asks for the genre the first time (the nine: lo-fi, acoustic, pop, trap, post-punk, punk, post-hardcore, hard rock, metalcore; lo-fi is the default) and remembers it in the project.
  1. Each track's part is decided from its sound first (a kit is drums; the shelf says bass, keys, pad, lead), then from its name (English and Spanish), then from how it sounds.
  2. Each track is bounced by itself, without the mix's own processing, in the render worker.
  3. `auto_mix` gives each track a chain, a level and a place; `fit_master` fits the master to the genre's loudness under a −1 dB ceiling.
  4. The result is written as ordinary values: the track's volume and pan, its **mix chain** effect (four-band EQ, cuts, de-esser, compressor, drive, chorus, width) with the settings learned, its room and echo sends, the room's and echo's settings, the pump for the genres that duck under the kick, and a mix chain on the master before the lo-fi and the limiter.
  5. All of it is one step of undo, named "mix (lo-fi)".
- Every value the mix wrote is remembered beside it. Mixing again replaces values still equal to what the mix wrote and leaves any the person moved since. A **lock** on a track's strip makes the mix skip it.
- The mix chain's page shows its curve on audio/ui's plot with the four bands draggable, the compressor's reduction, and its few knobs.
- **Compare (16).** Held (or toggled with a long press), it bypasses every mix chain and the master's, and plays at the gain that matches the mix's loudness without passing the ceiling (`bypass_gain_db`, measured through Mjolnir's own master when the song is mixed and kept on the project as `mix_compare_db`; applied before the master's lo-fi and limiter).
- Mixing works while the song plays; the bounce takes a moment and shows its progress on the key itself. It needs no network: everything runs in the app.

### Tuner (ticket 17)

- A view of its own, opened from the top bar's tools key (a tuning fork) on every face and from the sampler's *record*; not a fifth face.
- It listens to the microphone (the browser's, Electron's, Android's `RECORD_AUDIO`); detection is the vendored one (YIN, 27 to 550 Hz, one note at a time), run in the engine on the input, the reading sent to the view about thirty times a second.
- It shows the note, the string, cents on a ±50 ruler, and "in tune" within ±5. Instruments and tunings as the vendored table has them (twelve, in English and Spanish); string *auto* or chosen; A4 from 430 to 450 Hz.
- A reference tone of the string in hand, with its level. The song is paused while the tuner is open.

### Ready-made loops (tickets 21, 22)

- Bifrost's loop library is copied as it is: `ui/src/lib/loops/` holds `midi.ts`, `drums.ts`, `harmony.ts`, `index.ts` and the few pure helpers they need from Bifrost's model, meter and theory, behind one small shim (`ui/src/lib/loops/host.ts`) that gives them Mjolnir's ticks and note shape. It is pure data and pure functions; a later copy from Bifrost replaces the files and leaves the shim. `uid` takes a seed in tests.
- `placeLoop(loop, {beats, unit, key, bpm})` gives the notes in the song's key and meter; a new action `write_loop {track, slot, bars, notes}` writes them as one step of undo. Auditioning uses the existing preview path with the track's sound, in time with the song.
- Mjolnir's nine grooves (`grooves.rs`) stay in the engine and are listed on the same shelf, first, under *essentials*.
- Where it is: an empty loop offers *start from a loop*; inside a track, *edit → start from*. The shelf opens already filtered to what fits the track (a kit: drums; an instrument: by its shelf, bass / chords / arp / lead), then genre chips, then part chips (main, fill, variation, intro), and a field to type in.
- Agreement between parts: when a section already holds a harmony loop, the shelf lists first the loops with the same chords, and a loop kept into that section is placed over those chords (`placeLoop` returns `chords`; the section remembers them).
- A loop written in another meter is cut to the song's bars where the library allows it, or shown greyed with the reason.
- **Styles (22).** *start a beat* shows cards: empty, lo-fi, boom bap, trap, drill, house, techno, drum and bass, reggaeton, pop, rock, funk. A style is data (`ui/src/lib/styles.ts`): a tempo, a key, a kit, the *main* drum loop of its genre, and the sounds a bass and a keys track would take. Choosing one makes the set with the kit track playing; the other tracks are not made until the person adds them, but *add a track* then offers "bass" and "keys" with those sounds first.

### Hints and lessons (tickets 23, 24; [`lessons.md`](lessons.md) has the format and the scripts)

- **Hints.** Every control and part has a hint: one line, plain words, with the musician's term and the key binding where there is one ("how much of this track goes to the room · reverb send"). On a desktop it shows on the status line at the foot when the pointer is over the control; on touch, *?* at the foot turns on hint mode, in which a touch shows the hint and does nothing else, until *?* is touched again. Hints are data keyed by the part's `data-mjolnir` name (`ui/src/lib/hints.ts`, English and Spanish); a test fails when a part with `data-mjolnir` has no hint.
- **Words.** Nine music words have a one-sentence explanation each, shown from the help sheet and wherever a lesson uses the word.
- **Lessons.** A lesson is a small set and a list of steps. A step has a line or two of text, the part it points at, and a condition on the project or the transport that says it is done. Conditions come from a short fixed list of predicates evaluated in the UI on what the engine last answered: no lesson runs code. Ten lessons ship, from "your first beat" to "finish and share"; each takes two to four minutes.
- A lesson runs in a real set. The step sits in a strip above the foot, never over the work; the part it points at is ringed. *leave* keeps the set as the person's own. Which lessons are done is kept on the device; nothing is counted or scored.
- *learn* is on the first screen and on the set face.

### Project files ([`lf-mapping.md`](lf-mapping.md) is the full mapping; tickets 18, 19, 20)

- **`.lf` is Mjolnir's only saved form** (ADR 0001): the container and schema of `lf/1` exactly as Bifrost's `docs/lf-format.md` defines them. Mjolnir writes `"app": "Mjolnir"`.
- **The container (18)** is a new crate, `crates/lf`: a reader and writer of stored zip archives (no compression, CRC-32, UTF-8 names), `manifest.json`, `project.json`, `summary.json`, `preview.wav`, `audio/<id>.wav`, with no third-party crate. It keeps unknown manifest fields and unknown entries and copies unchanged audio byte for byte. It refuses a newer major version and opens a newer minor one with a notice.
- **The model takes lf's shape (19).** Mjolnir's project gains what lf has and it lacked: string ids on tracks, patterns, notes and clips; clips placed in beats with an offset; an effect list; recordings as named audio beside the project instead of base64 inside it. Where the two differ in resolution (Mjolnir counts 96 ticks to a quarter, lf 48) the file is written in 48 and Mjolnir's finer value is kept beside it. `lf-mapping.md` gives every field.
- **Unknown things are kept.** The reader keeps the `project.json` it read as a JSON tree; the writer lays what Mjolnir knows over that tree, matching objects by id, so any field of any object Mjolnir did not understand goes back untouched, in place. A test writes a project carrying an unknown field at every level and reads it back.
- **What Mjolnir adds to the format** is proposed to Bifrost as `lf/1.1` (additions an older reader ignores and keeps): `scenes` (the loops grid), a pattern's own `automation`, a kit lane's `pad`, a key's finer `mode`, a note's finer time. Until Bifrost reads them, Bifrost keeps them, as the format requires.
- **Playing what Bifrost made (20).** Mjolnir plays: kit and instrument tracks, sampler tracks, the four effects it has, plain audio clips (placed, offset, gain, fades, muted), the song's loop region, markers (shown on the timeline's ruler), time signatures, and automation of level, pan, tone, drive and echo. It does not play, says so once on opening, and keeps: plugins, Bifrost's other effects, buses other than the room and the echo, sidechains, takes and comps, and audio clips that are stretched, sped, shifted or reversed. Chats are kept and never shown. The notice is one sheet: "This song has 2 things Mjolnir can't play: a plugin on *Lead*, takes on *Vox*. They are still in the file → open it in Bifrost to hear them."
- **Limits.** Sixteen tracks play; further tracks are listed, greyed, and kept. Recordings play up to ten minutes in all on a phone and thirty on a desktop; beyond that the longest are left silent and named in the notice.
- **Old files.** `.mjolnir`, `.yggdrasil`, `.tinydaw` and bare `.json` sets open and are converted in memory; they are never written again. Sets in the browser's storage are converted the first time 0.5.0 runs, the old rows left where they were.
- **Saving (19).** In a browser and on Android a project is kept in the app's storage a moment after every change, as now, as `.lf` bytes; *save a copy* hands over the file (a download, or the system's share sheet on Android). On a desktop saving is explicit (ADR 0002, following Bifrost's): a project is bound to the file it was opened from or last saved to; ctrl s writes it, ctrl shift s another; the title shows a dot when there are changes; closing asks *save / don't save / cancel*. A recovery copy beside the file (`.<name>.lf.recovery/`) is written a moment after each change, offered back after a crash, removed on a clean save or close. A file is written whole beside the old one and renamed over it.
- **Tested against the real thing.** `tests/fixtures/lf/` holds project files written by Bifrost 0.7.0 (and 0.8.0 when it exists), each with the `preview.wav` Bifrost put in it. Tests open each, check the notice, save, and compare the saved file's `project.json` with the original (only fields Mjolnir owns may differ), and compare the loudness of Mjolnir's bounce with the preview's for the fixtures that use only what Mjolnir plays (within 1.5 LU).

### The desktop app (ticket 25)

- Mjolnir's desktop app is already Electron (^33) serving the web app from `app://mjolnir/`; the engine stays the wasm module in a worklet (no native engine: `guide/ARCHITECTURE.md`, "Why not native audio"). What changes is the shell, brought to what Bifrost's does:
  - a sandboxed, context-isolated window with a preload that exposes `window.mjolnirDesktop` (save, open, reveal, projects, updates, onMenu, onOpen); every IPC handler checks the sender's URL; permissions on an allowlist (microphone, MIDI); navigation blocked, links opened in the system browser;
  - a projects store: a library folder of `.lf` files (Documents/Mjolnir), recent files, recovery copies, three dated backups per project;
  - file associations: `.lf` (shared with Bifrost: the system asks which app; Mjolnir registers as an editor, not the default), and `.mjolnir` to open old sets;
  - single instance, and a file handed by the system queued until the page is ready (as today);
  - the menu: File (new, open, save, save as, save a copy, export, recent), Edit, View, Help. No Agent menu;
  - an update check: the latest GitHub release read at start, a line on the status bar with a link when it is newer; nothing is downloaded;
  - packages as today (AppImage; NSIS and portable for Windows; a disk image for each Mac architecture), built by `scripts/release.sh` on one Linux machine.
- **Tests on the real window**: `desktop/tests/*.cjs`, each a script that starts the built app and prints ok or FAIL lines, and `scripts/desktop-tests.mjs` that runs every file found there (under `xvfb-run` without a screen) and names the ones that failed. New files are picked up by being there.

### Android and the installed web app (ticket 26)

- Android stays a WebView shell built by hand (`android/build.sh`), minSdk 26. It gains: opening `.lf` (VIEW and SEND intents, by extension and by `application/x-bifrost-project` / `application/octet-stream`), *save a copy* through the share sheet as well as into Downloads/Mjolnir, the tuner's and the sampler's microphone, and MIDI (ticket 28).
- The installed web app's manifest handles `.lf` (`file_handlers`), keeps `.mjolnir` for old sets, and the service worker's cache name moves to `mjolnir-v2` with the piano file and the lessons' sets among what it keeps.

### Controllers (tickets 27, 28)

- **Learn (27).** Holding (or right-clicking) any knob, fader, pad, step-lane, transport key or punch effect offers *learn*; the next controller message (a CC, a note, a program change) binds to it; *forget* unbinds. Bindings are kept per controller (by the name the system gives it) in the app's storage, and listed on the set face under *controllers*, where a layout can be cleared, exported and imported as a small JSON file.
- The fixed routing of `engine/src/midi.rs` becomes the default layout: keys play the track in hand, channel 10 plays the pads, CC 64 sustains, and the MiniLab factory CCs drive the track knobs. A learned binding overrides it.
- A knob bound to a control takes over smoothly: it does not jump until the hardware passes the value on screen.
- **The FM-1 with Sloop.** A layout named for it ships in `ui/src/lib/controllers/`. Sloop is GPL-3.0 and Mjolnir is MIT: **no code and no sound of Sloop's is copied or ported** (ADR 0005); the layout is made only from what the device sends, read from its public MIDI documentation and from the device itself. The ticket lists what it could verify without the hardware and leaves a checklist for the owner, who has one.
- **Android (28).** If the WebView's Web MIDI works once its permission request is granted, that is used; if not, the shell bridges `android.media.midi` (USB and Bluetooth) to the same `{type:"midi"}` action the web sends. The ticket tries the first before building the second.
- Following or sending MIDI clock is out of scope.

### Look and identity (tickets 03 to 07)

- **The standard.** Everything drawn follows https://github.com/lofisons/audio-ui-implementations (read at `6d82ebb`): the preset `b3XobEmJ46` (lyra, neutral, square corners, Geist Mono with Geist for headings, Remix icons), light and dark from the system at first paint, never a raw colour, sizes from the scale, parts carrying `data-mjolnir` attributes that sheets and tests select on.
- **Svelte stays** (ADR 0004). audio/ui's primitives and styled elements exist for Svelte; they are copied into `ui/src/components/audio-ui/` with audio/ui's CLI, their look is the lyra style's plain CSS copied into the app, and the theme is the standard's `theme.css` tokens without Tailwind. ui-sdk's Svelte package gives dialogs, menus, sheets and listboxes (`ui/src/components/ui/`). Mjolnir's own parts stay in `ui/src/components/` and meet audio/ui in one module, `ui/src/components/kit/` (the standard's `components/<app>/ui`).
- **What goes.** Paper Mono, the grain, the paper theme and its switch (the system decides), the `--id-0..7` colours, the lettered-plate icon and its script.
- **The icon (03).** The art is `tools/icon/icon-art.webp` (a hammer in crayon on white paper, 1254 px square, committed with this plan). `tools/icon/make_icon.py` is replaced by the standard's script, run with `--air=0.84` because the art is a figure on paper (cut edge to edge, the strap touches the squircle's lower curve; at 0.78 it is clear; the ticket looks at 1024 and at 32 px and settles the value). It writes `icon.png` on Apple's grid (824 in 1024, with its shadow), `icon.icns`, `icon.ico` and the favicon. Besides those:
  - the web app: `favicon.ico`, `apple-touch-icon.png` (180, the art on its paper, square: iOS cuts it), `icon-192.png`, `icon-512.png` (the squircle, edge to edge), `icon-maskable-512.png` (the art at 0.66 on its paper, square, so any mask clears it);
  - Android: an adaptive icon (foreground: the hammer at 0.60 on transparent; background: the paper's colour) and legacy `ic_launcher.png` at five densities as the squircle;
  - the site: its favicon and the picture at its head.
- **The bands (05).** Track colours come from the icon. Measured from the art in OKLCH:

  | Band | l | c | hue |
  |---|---|---|---|
  | cobalt | 0.47 | 0.15 | 260 |
  | periwinkle | 0.70 | 0.12 | 274 |
  | lilac | 0.73 | 0.11 | 294 |
  | ember | 0.68 | 0.18 | 35 |
  | orange | 0.73 | 0.15 | 52 |
  | yellow | 0.86 | 0.14 | 85 |
  | green | 0.68 | 0.13 | 150 |

  `MID_L` 0.69, `MID_C` 0.14. A track stores a hue; new tracks take the bands in order; a track from before the bands goes to the nearest. (lf's `track.hue` is exactly this.)
- **Which audio/ui part does which job:**

  | In Mjolnir | audio/ui |
  |---|---|
  | every knob (track knobs, sound knobs, effects) | Knob; pan bipolar |
  | the two first sound knobs together | XY pad |
  | a strip's level | Fader with a Meter |
  | the sixteen pads | Pad |
  | the keyboard | Piano |
  | drum lanes | Sequencer |
  | the roll | Piano roll |
  | the timeline | Timeline |
  | the sampler's sound, an audio clip | Waveform |
  | the mix chain's curve | Plot |
  | attack and release, the instrument's envelopes | Envelope |
  | play, stop, record, tempo, key, position | Transport bar and LCD |
  | keys, toggles, menus, sheets, lists | `components/ui` on ui-sdk |

  The screen at the top (the "sand" scope) stays Mjolnir's own canvas and reads the theme's tokens.
- **Touch.** Control heights are the scale's 24, 32 and 40; on a touch screen nothing a finger must hit is under 40 high, and its hit area is at least 44. Nothing is written under 10 px.
- **Behaviour that comes with the parts** and is kept everywhere: change while dragging and commit on release (one step of undo per gesture); a wheel over a control changes it and does not scroll; arrows and Page keys; double click or Enter types a value; shift fine-adjusts; double click on the label resets.
- **Taken from Bifrost's interface work** (0.6.0 to 0.7.0) where it fits a smaller app: the sound picker that auditions on press and stays open; undo that says what it undid; Escape cancels any drag; a readout beside the pointer while dragging a note or clip (bar.beat); one wheel scheme for the roll and the timeline; one export sheet with progress and cancel.

### Export (ticket 29)

- One sheet, from the timeline, the set face and ctrl e: **what** (the song; just this section as a loop; one file per track; MIDI; the project as `.lf`) and **how** (WAV at 16 or 24 bits). It remembers its choices, shows progress, can be cancelled, and several files arrive as one zip, as now.
- A bounce that would clip is lowered as a whole and says by how much. No MP3, FLAC or OGG in 0.5.0.

### The faces after 0.5.0

Four faces, as now: **loops**, **timeline**, **mix**, **set**. The top bar: `mjolnir` (goes to loops), the faces, tools (tuner). The screen under it: the scope, tempo, key, position. The foot: the hint line, `?`, `fx`, `rec`, `play`.

- **loops**: the grid. An empty loop: *write* or *start from a loop*.
- **inside a track**: back, tracks, section, **sound**. A kit: lanes and pads. An instrument: the roll, keys or pads. *edit* holds *start from*, copy, paste, move, harmony, clear.
- **sound**: the shelf; four knobs and the XY pad; *fx* (up to three effects); *more* (the instrument's pages, or the kit's pads and levels, or the sampler).
- **timeline**: lanes, the ruler with markers and the loop region, *export*.
- **mix**: *mix it*, genre, *compare*, *notes*; a strip per track (level and meter, pan, room, echo, lock, mute, solo; on a phone the rest behind `···`, where the seven track knobs also are); the master (level, loudness, room, echo, pump, lo-fi).
- **set**: projects, *learn*, demos, the project's name, tempo, swing, key; metronome, snap, count-in; language; controllers.

### Upkeep (tickets 01, 30)

- Checks: `cargo test --workspace`; `pnpm check`; `pnpm test:unit` (pure modules, Node's test runner, beside their files); `pnpm build && pnpm test:ui` (Playwright, phone 360 × 740 and 412 × 800, desk 1280 × 800); `pnpm desktop:test:all`. `pnpm test` runs all but the desktop's. No GitHub Actions.
- `AGENTS.md`, `GLOSSARY.md` and `plans/` are kept current by every ticket that changes a term, a decision or a command.
- The release (30) rewrites `README.md`, `guide/GUIDE.md`, `guide/ARCHITECTURE.md`, `INSTALL.md`, `SAMPLES.md`, `CONTRIBUTING.md`, `site/index.html` and the changelog, takes the screenshots again, and sets 0.5.0.

## Testing Decisions

- **Engine (cargo).** Every vendored crate's own tests. No allocation in the audio callback with every new processor in the path. Old-sound equivalence (each 0.4.0 sound, before and after). The cost benchmark's numbers printed and checked against the budget on the machine that runs it. The sampler's modes (no click at a loop's seam, one-shot length, hit count on a known break). The tuner's detector over every tuning's strings. Loudness against BS.1770's test signals. A mix of a small rendered song lands within 0.5 LU of each genre's target, under the ceiling.
- **The file (cargo and unit).** The container against files written by Bifrost; unknown fields and entries kept at every level; a newer minor opens with a notice, a newer major is refused; every 0.4.0 demo converts and renders the same; every fixture round-trips.
- **Unit.** The bands. Loop placement in every key and meter the library has (copied tests from Bifrost, run against the shim). The mix's marks (mixing again keeps what the person moved). Part guessing from sound and name. The lesson predicates. Every `data-mjolnir` part has a hint in both languages. The shelf holds every sound once.
- **Actions.** Each new action at the one door: `write_loop`, the sampler's, the effects', `mix`, `measure`, `compare`, the tuner's, `learn_midi`, opening and saving `.lf`.
- **The built app in a browser (Playwright, phone and desk).** A beginner's path: start a beat with a style, add a bass loop, add chords, mix it, export. The first lesson from its first step to its last. A sound's four knobs and the XY pad change what is heard (a render before and after differs). The tuner reads a synthetic tone fed as the microphone. A Bifrost fixture opens with its notice and saves unchanged. Both themes at each size, compared with kept screenshots.
- **The desktop window.** Save, Save As, the unsaved mark, the question on close, recovery after a killed process, a `.lf` handed on the command line, the update line with a stubbed address.
- **By a person, before release** (a checklist in ticket 30, because no script can): the Android package on a real phone (audio, microphone, a controller, opening and sharing a `.lf`); the Windows installer and the Mac disk image opened once each; the FM-1 with Sloop; and ears: every shelf sound heard once, a mix of each demo in three genres, the piano after its first load.

## Out of Scope

- An assistant, a chat, or any AI inside Mjolnir; any server, WebMCP or MCP door.
- A plugin build of Mjolnir or of its instrument (VST 3, CLAP, AU).
- A native audio engine; iOS; a Mac build that is signed and notarised.
- Recording audio tracks and takes, comping, stretching audio, buses beyond the room and the echo, sidechains, third-party plugins, Bifrost's other effects: Mjolnir keeps them in a file and does not play or edit them.
- Showing or editing chats.
- MIDI clock in or out; MIDI output to hardware.
- Anything of Sloop's code or sounds; new FM sounds made after it (they need the owner's ears and are a later release).
- MP3, FLAC or OGG export.
- Changes to Bifrost. What Bifrost should learn (`lf/1.1`) is written in `lf-mapping.md` for Bifrost's own plan.
- Deleting the retired repositories (the owner does it).
- Any GitHub Actions workflow.

## Further Notes

- **Order.** Clear the ground first (01 to 03), then the look (04 to 07, which every later ticket draws on), then the vendored engines (08, 09), then what is built on them in three lines that can run in parallel: sounds (10 to 12), effects and mixing (13 to 17), and the file (18 to 20). Then loops, styles, hints and lessons (21 to 24), which depend on most of it; the hosts (25, 26); controllers (27, 28); export (29); the release (30).
- **The biggest risks**, in order: the instrument's cost on a phone (ticket 10 measures before anything is built on it, and the spec says what gives if the budget is missed); the model taking lf's shape (ticket 19 touches the controller, the engine and every action: it is done behind the old demos rendering identically); audio/ui's Svelte adapters covering every part (ticket 06 starts by listing which exist; a missing one is built headless on ui-sdk and the gap written down).
- **`main` and `dev`.** This plan was written on `dev`'s state. `main` holds 0.3.0; the owner decides when 0.4.0 goes to `main`. The plan's files touch nothing that exists, so they sit on either.
- **Ears.** Several things here were tuned by measurement in their own repositories and have had few listeners. Where a ticket says "sounds the same", a render is compared; where it says "sounds good", a person listens, and the ticket says who must.
- **After 0.5.0**: FM sounds in the spirit of a hardware groovebox; MIDI clock; recording audio on the timeline; iOS.

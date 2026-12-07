# Where each part of 0.5.0 comes from

What was read to write this plan, at which revision, and what is taken from each. Every repository is lofisons' own and MIT unless said otherwise. The upstream repositories are being retired: once copied, the code is Mjolnir's to change.

| Repository | Read at | Licence |
|---|---|---|
| lofisons/mjolnir (`dev`) | `6ef867c` | MIT |
| lofisons/odin, now Bifrost (`main`) | `63c201c` (0.7.0, with the plan for 0.8.0) | MIT |
| lofisons/freya | `88a1dd8` (0.1.0) | MIT |
| lofisons/volundr | `def0d2d` (0.1.0) | MIT |
| lofisons/Valkyria | `55b03ab` (0.1.0) | MIT; piano recordings CC0 (VSCO-2 CE) |
| lofisons/audio-ui-implementations | `6d82ebb` | MIT |

Not lofisons': audio/ui (https://www.audio-ui.dev) and ui-sdk, used as the standard says; Geist and Geist Mono (OFL); Remix icons (Apache 2.0). Sloop (GPL-3.0): nothing taken (ADR 0005).

## Mixing: from Freya

Taken: `crates/engine` (`freya-engine`), whole. It depends on `serde`, `serde_json` and `hound`, already in Mjolnir's tree; pure `std`, no `unsafe`, already built for wasm upstream.

| Module | What Mjolnir uses it for |
|---|---|
| `analysis` | loudness (BS.1770 gated, short-term, true peak), `analyze` (`Stats`: bands, crest, width, correlation, clipping), `role_from_name` (English and Spanish), `role_from_sound`, `balance(genre)`, `track_notes`, `mix_notes` |
| `presets` | `role_preset(genre, role)`, `space(genre)`, `master(genre)`, `genres()` |
| `auto` | `auto_mix`, `fit_master`, `Report {mix, limiting_db, bypass_gain_db, notes}` |
| `dsp`, `mixer` | the per-track chain (`Strip`) as the mix chain effect; `chain_response` for the curve |
| `live` | not used: Mjolnir bounces and measures, it does not learn live |
| `wav` | not used: Mjolnir has its own |

Its numbers, for the manual and the tests:

- Genres and their loudness (LUFS): lo-fi −16, acoustic −16, post-punk −11, pop −10, hard rock −10, punk −9.5, trap −9, post-hardcore −9, metalcore −9. Ceiling −1 dB.
- Roles (17): kick, snare, toms, hats, drums, perc, bass, sub, guitar, lead, acoustic, keys, synth, vocal, backing, fx, mix.
- The chain, in order: trim, low cut, high cut, four-band EQ (low shelf 100 Hz, bell 400 Hz, bell 3 kHz, high shelf 8 kHz; ±18 dB), de-esser, compressor (ratio 1 to 20, threshold −60 to 0 dB, attack 0.1 to 200 ms, release 5 to 2000 ms), drive, chorus, width (0 to 2). Then level, pan, sends, duck.
- Notes: per track silent, clipped, phase, wide low, rumble; for the song silent, loudness (over 1.5 LU off), over the ceiling, crushed (crest under 6), mono, balance (a band over 5 dB off), limiting (over 7 dB held back).

Not taken: `freya-app`, `freya-web`, `freya-mcp`, `freya-plugin`, its interface, its desktop shell, `.freya` sessions.

Where its parts already overlap Mjolnir's: Freya has a reverb, an echo, a tape and a lo-fi of its own. Mjolnir keeps its plate as the room, takes Volundr's tape echo as the echo, and Volundr's lo-fi on the master; Freya's `space(genre)` and `master(genre)` are translated onto those (decay to room size, echo time and feedback to the tape echo's, lo-fi amount to the lo-fi's knobs). The translation table, written and tested in ticket 15 (`crates/app/src/mix.rs`, its tests `the_translation_table_*`):

| The mixing engine's | Mjolnir's | How |
|---|---|---|
| `space.decay` (s, 0.8–2.2 in its genres) | the room's size (`master.space`, the plate's decay 0.55 + 0.4 × size) | (decay − 0.6) / 1.8, 0 to 1 |
| a track's `reverb` send (0–0.35) | the track's room knob (sends its square × 1.6) | √(reverb / 1.6) |
| a track's `echo` send | the track's echo knob (sends 0.9 at full) | echo / 0.9 |
| `space.echo_ms` | the tape echo's sync, or its time | the note value at the song's tempo within 15 % (1/2 … 1/16, 1/8T), else the time itself, free, 30–2000 ms |
| `space.echo_feedback`, `space.echo_tone` | the tape echo's feedback and tone | as they are, 0 to 1 |
| the master's `lofi` and `tape` | the tape echo's wobble and drive | wobble 0.1 + lofi × 0.6; drive tape × 0.5 |
| the master's `lofi` (wow, dust, a dull top) | the lo-fi's tape, vinyl and some warmth | tape lofi × 0.8; vinyl lofi × 0.5; warmth tape × 0.8 + lofi × 0.3 |
| the master's `width` (1 as it is) | the lo-fi's width (0.5 as it is) | width / 2 |
| the tracks' `duck` (the share of level that makes room for the kick) | the pump (ducks 0.85 of the level at full) | the mean duck / 0.85 |
| a track's `gain_db` and `trim_db` | its fader (volume v² × 1.4) and its mix chain's trim | the fader moves by the gain (kept between 0.05 and 1), the trim takes what the fader could not, and the compressor's threshold moves with the gain |
| the master's EQ and compressor, `fit_master`'s gain | the master's mix chain (before the lo-fi and the limiter) | its trim is the master gain, fitted by measuring Mjolnir's own master (mix chain, lo-fi, limiter) until the song is within 0.1 LU of the genre's loudness, true peak under −1 dB |

## Tools and effects: from Volundr

Taken, each whole with its tests:

| Crate | In Mjolnir | Knobs (range, default) |
|---|---|---|
| `lazy-core` | shared: the `Piece` trait, parameters, `dsp`, `fft`, `master` (the lo-fi bus), `wav`, `smf`, `rand` | — |
| `heimdall` | **tuner** | instrument (12 tunings, guitar 6); string (auto, 1–7); A4 430–450 Hz (440); tone on/off; tone level 0–1 (0.35); mute |
| `muninn` | **sampler** | start, end 0–1; mode keys / one shot / hits; root (60); pitch ±24 st; fine ±100 ct; attack 0–2000 ms; release 1–4000 ms (60); loop, reverse, normalise; volume (0.8). 16 voices |
| `loki` | **pitch shift** | pitch ±24 st; fine ±100 ct; mode smooth / grain; grain 10–120 ms (45); feedback; width; mix. Smooth is a phase vocoder with a window of latency |
| `draupnir` | **tape echo** | time 30–2000 ms (380); sync free, 1/2, 1/4., 1/4, 1/8., 1/8, 1/8T, 1/16; feedback (0.45); tone (0.5); wobble (0.25); drive (0.2); ping pong; mix (0.35) |
| `sindri` | **lo-fi** | tape (0.25); warmth (0.3); vinyl (0.15); crush (16 to 4 bits); age (hold 1 to 12 samples); width (0.5); volume; mix |

Tuner details: YIN on the input decimated to about 12 kHz, a 4096-sample window, range 27 to 550 Hz, in tune within ±5 cents, ruler ±50. Tunings (MIDI notes, thick to thin): guitar 6 and acoustic 40 45 50 55 59 64; guitar 7 35 40 45 50 55 59 64; drop D 38 45 50 55 59 64; drop C♯ 37 44 49 54 58 63; drop C 36 43 48 53 57 62; drop B 35 42 47 52 56 61; seven-string drop A 33 40 45 50 55 59 64; ukulele 67 60 64 69; bass 4 28 33 38 43; bass drop D 26 33 38 43; bass 5 23 28 33 38 43; bass 6 23 28 33 38 43 48. Reference tone: a sine with a little second and third harmonic.

Sampler details: hits are found by a fast envelope against a slow one (a hit where fast > 2.2 × slow + 4 % of the peak, at least 70 ms apart, walked back to a zero crossing). A loop's seam crossfades over about 8 ms. Cutting a part writes a 24-bit WAV.

Work needed before they run in Mjolnir (ticket 09): the tuner's `process` allocates every block (it re-reads its tunings table): parse once. The sampler opens and writes files: take and give bytes. None has been built for wasm: they use only `std`, so it should build; the ticket proves it.

Not taken: `lazy-vst3`, `lazy-clap`, `lazy-ui`, `volundr-ui`, `volundr-vst3`, `volundr-cli`; every `mjolnir*` crate there (an older Windows beat tool of the same name) and its `SAMPLES.md`. **Bragi** is only a spec (`specs/bragi.md`: a felt piano and keys); the instrument's piano section covers it and nothing is ported. The sampler's *stems* mode is only a spec too: out.

## Sounds: from Valkyria

Taken: `crates/engine` (`valkyria-engine`, about 12,500 lines), with `presets/factory.json` and `assets/piano/` (8.0 MB).

- Four sections: **piano** (Soft Felt and Upright sampled; Tine EP, Reed EP, Clav modelled; 64 voices), **organ** (tonewheel with drawbars, percussion, vibrato and rotary; two transistor organs; pipe), **synth** (two wavetable oscillators with unison and warp, sub, noise, two filters of twelve types, three envelopes, four LFOs, a sixteen-slot mod matrix; up to 32 voices), **sample** (Mjolnir's own sounds).
- Effects, in order: drive, tremolo, flanger, phaser, chorus, delay, compressor, EQ, reverb.
- About 296 parameters by string id (`osc_a.pos`, `fx.reverb.mix`), described by `params::defs()`; four macros (`macro.1` to `macro.4`) with no names of their own, routed through the mod matrix.
- 48 programs: Init 2, Lead 4, Bass 5, Pad 4, Pluck 3, Keys 2, FX 2, Piano 8, Organ 7, "Mjolnir" 5, Layer 4, Split 2. Its sample section lists 45 of Mjolnir's sounds: 10 presets, 4 textures, 24 macro-synth sounds, 7 kits.
- State: `state_json` / `load_state_json`; a program is `{name, category, about, params}`.
- API: `Shared::new()`, `Engine::new(sr, shared)`, `engine.process(events, l, r)`, `Service::tick()` for what must happen off the audio path.

Work needed (tickets 08 to 10): it depends on `mjolnir-engine` for the sample section, which would make a cycle, so Mjolnir's sound makers move to `mjolnir-sounds` first. It has never been built for wasm: `Service::spawn` uses a thread (drive `tick()` instead); the denormal guard has an empty fallback for other targets already. Its piano bank takes about a second to decode the first time. Its own README says nobody has listened yet: a person does before release.

Not taken: `valkyria-ui`, `valkyria-editor`, `valkyria-plugin` (VST 3), `valkyria-app`, `valkyria-mcp`, its packaging and installer.

## The file, the loops, the shell and the manners: from Bifrost

Nothing of Bifrost's is vendored as a crate. Taken:

- **The format**: `docs/lf-format.md` (`lf/1`), ADR 0001 and 0002. Mjolnir writes its own reader and writer in Rust (`crates/lf`) from the document, and checks them against files Bifrost wrote. Bifrost's own tests already expect a Mjolnir manifest and Mjolnir entries to survive.
- **The loop library**: `lib/bifrost/loops/` (`midi.ts`, `drums.ts`, `harmony.ts`, `index.ts`) and the helpers they need from `model.ts`, `meter.ts` and `music/theory.ts`, copied as TypeScript. 226 loops: drums 93, chords 39, bass 39, arp 39, lead 16; thirty genres (essentials, boom bap, lo-fi, trap, drill, house, techno, drum and bass, reggaeton, funk, rock, pop, punk, post-punk, metalcore, post-hardcore, hard rock, shoegaze, jazz, bossa nova, afrobeat, flamenco, classical, blues, j-pop, alt rock, neo-soul, emo, synthwave, gospel). About 55 KB of source. Their tests (`midi.test.mjs`) come too.
- **The desktop shell's design**: `desktop/main.cjs`, `preload.cjs`, `projects.cjs`, `updates.cjs`, `after-pack.cjs`, and `scripts/desktop-tests.mjs`, as the model for Mjolnir's (not copied line for line: Bifrost starts a native engine, Mjolnir does not).
- **The pad table**: which pad of a Mjolnir kit each of lf's eight drums is (`engine/src/instrument.rs`).
- **Interface manners** from 0.6.0 to 0.7.0, listed in the spec.
- **How a plan is written**: `docs/agents/issue-tracker.md`, the spec and ticket shapes.

Not taken: the assistant, chats, mentions, plugins, the native engine, takes and comps, the audio editor, Next and React.

## Look: from audio-ui-implementations

All seven documents apply. Templates copied: `shared/theme.css` (as tokens, without Tailwind), `shared/scale.css`, `shared/colors.css`, `shared/bands.ts` and its test (with Mjolnir's bands), `shared/skills-lock.json`, `identity/make_icon.py`, `identity/sample_palette.py`. Not `react/components.json`: Mjolnir is Svelte and takes the primitives with audio/ui's CLI.

One step of the standard's checklist is not done: step 6, "the door for agents" (ADR 0003).

## Ideas, not code

- **Korg Gadget**: an instrument is a toy with few controls; you cannot play a wrong note; a song is scenes. Mjolnir takes the manner (design rules 1, 2, 3, 8), nothing else.
- **Sloop on the M-VAVE FM-1**: a whole song from one small box. Mjolnir takes the aim, and supports the box as a controller. No code, no sound (ADR 0005).

# Working on Bifrost Pocket

## The bar

Simple purpose, simple architecture, simple design, simple implementation. Before adding, ask what can be removed. The interface is drawn with lofisounds 2.0, *ultramar print* (`docs/MIGRATION-2.0.md`): ultramarine ink on printing paper, or cream on ultramarine in the dark, as the system is; plates sharing 2 px outlines, 1 px divisions, square corners; one loud word a view in Dela Gothic One, Geist Mono for the interface, Geist Pixel for a screen's numerals; pressed, chosen and playing in the ink negative; a track's band (one of the nine) tells it apart, signal colours only on an LED beside its word.

## Layout

The engine knows nothing about screens; the interface knows nothing about audio. They meet in `crates/app`: an action goes in as JSON, the project (or nothing) comes back. Add a capability there first, with a test, then draw it.

## Checks

```sh
cargo test --workspace     # the engine: sequencer, DSP, files, no allocation in the audio callback
pnpm check                 # types
pnpm test:unit             # pure modules: every *.test.mjs beside its file under ui/src, and desktop/*.test.cjs
pnpm build && pnpm test:ui # the built app, driven in a browser at 360 × 740, 412 × 800 and 1280 × 800
pnpm test                  # all of the above, in that order, stopping at the first that fails
pnpm desktop:app           # the built page copied into the desktop shell (desktop/app)
pnpm desktop:test:all      # the real desktop window: every desktop/tests/*.cjs, under xvfb-run without a screen
```

The desktop tests need the shell's own packages once (`cd desktop && pnpm install`). Each file starts the app in a room of its own (its data and projects folder in a temporary folder, `POCKET_USER_DATA` and `POCKET_PROJECTS`), answers the system's dialogs itself, and prints `ok` or `FAIL` lines; `pnpm desktop:test:all files close` runs only the files whose names hold one of those words. A new file in `desktop/tests/` is run by being there; files starting with `_` are helpers.

No GitHub Actions: these are run by hand or by the agent.

`cargo run --release -p pocket-engine --example parts` prints what each part of the audio path costs; `--example sounds` measures every synth sound's level and pitch; `--example bench -- file.mjolnir` times a whole set.

## Sounds

Sounds are built by scripts and committed as small WAV files: `tools/build_stem_sounds.py` (from the author's stems), `tools/build_instruments.py` (from a CC0 orchestra). A new sound needs its source and licence in `SAMPLES.md`. Measure before you trust: level, pitch, and no click at the loop.

## Words

English first, lowercase labels, no exclamation marks; a button says what happens. Spanish lives in `ui/src/lib/i18n.ts`. A failure says what happened, then `→` what to try.

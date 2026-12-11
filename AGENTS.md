# Working on Bifrost Pocket with an agent

Bifrost Pocket is Bifrost's sketchbook: a beat caught fast, on a phone, in a browser or on a desktop, without having to know music, then sent to Bifrost to be finished. The two share one project file (`.lf`). It grew out of Mjolnir, which is an app of its own (`plans/adr/0009`, `plans/adr/0010`).

Read `CONTRIBUTING.md` (the bar, the layout, the words), `guide/ARCHITECTURE.md` and `GLOSSARY.md` before changing anything.


## lofisons 1.0

Before any change, read [`plans/VISION-1.0.md`](plans/VISION-1.0.md): what each of Bifrost, Bifrost Pocket and Valkyria is, the owner's decisions of 2026-12-08 and the constitution (Matt Pocock's skills, the agents' doors, no GitHub Actions, the reference hardware).

## The plan in hand

`plans/pocket-1.0.0/README.md` is the release in hand: Bifrost Pocket 1.0.0, what Mjolnir 0.5.0 left (it was worked to 0.5.0b) narrowed to a sketching app (`plans/adr/0009`). Its tickets are the files of `plans/mjolnir-0.5.0/issues/` (read "Mjolnir" there as Bifrost Pocket), its spec `plans/mjolnir-0.5.0/spec.md` with the three documents beside it. How plans and tickets work here is in `plans/README.md`. Decisions that outlive a release are in `plans/adr/`.

## lofisounds and ui-sdk

The interface's audio parts are lofisounds (https://github.com/lofisons/lofisounds,
`lofisounds/`), React on the UI SDK. Before drawing or changing an audio control, follow the
lofisounds skill (`.agents/skills/lofisounds`); every part is drawn and
playable in `lofisounds/showcase/index.html`.

- Adopting lofisounds, and any change to an audio control, follows lofisounds'
  convention (`docs/00-adopt.md` there): its skill and `docs/01-install.md`,
  the showcase as the visual reference, every audio control of the app's own
  or of audio/ui replaced by lofisounds' parts, and a part the app lacks drawn
  in lofisounds first, never in the app.
- lofisounds is copied into `ui/src/components/lofisounds/` (with
  `node tools/lofisounds.mjs <path to the lofisounds checkout>`) and is ours to edit; a
  change that is not Bifrost Pocket's alone goes back to lofisounds first.
- The app's parts meet lofisounds in `ui/src/components/kit/`: thin wrappers that
  say Bifrost Pocket's units (0..1), its `data-pocket` names and how a gesture becomes one
  step of undo.
- The interface's parts (keys, switches, fields, menus, tabs, dialogs, toasts)
  are lofisounds' too (`ui/src/components/lofisounds/react/ui`, drawn by `ui.css`),
  used through `ui/src/components/kit/`. Never shadcn's `components/ui/`, never a
  `rounded-*` class: everything with an edge is square. A setting that acts at
  once is a switch; one that waits for a key to carry it out is a checkbox
  (`kit/Setting`).
- The theme is the lofisons theme (`ui/src/theme/`: `theme-plain.css`, `scale.css`,
  `colors.css`, copied whole by `tools/lofisounds.mjs`; Geist Mono, Geist and Dela
  Gothic One bundled from `@fontsource`, Geist Pixel in `ui/src/theme/fonts/`), imported
  once in `ui/src/main.tsx` before `lofisounds.css` and then `ui.css`. Colours are tokens
  or the app's bands (`ui/src/lib/bands.ts`, lofisons' nine): never a raw colour.
- The look is lofisounds 2.0, *ultramar print* (its `docs/08-design-system.md`; the
  migration and what was decided are in `docs/MIGRATION-2.0.md`). Bifrost Pocket has no
  board of its own: it is printed as board `07-bifrost` (the family) and boards 02 and 03
  (every part), in lofisounds' `lofisounds/showcase/reference/`. A view is plates that
  share 2 px outlines; its one loud word is the sound's name (the panel's head) or, where
  no panel shows it, the track's name on the screen; play is the one lifted key.
- Before using ui-sdk itself, follow the ui-sdk skill.
- The app's own parts carry `data-pocket` attributes, which styles, hints, lessons,
  controllers and tests select on: keep them when a part is replaced.
  `tests/lofisounds.spec.ts` checks the look on every face: nothing round but a
  knob or a LED, no text under 10 px, a key a row tall (32, 40 under a finger),
  the square switch, a knob's value read in one place.

Bifrost Pocket's own, beside the block:

- The interface is **React** on the UI SDK (`@ui-sdk/react`), its state a reactive store (`ui/src/lib/store.ts`: change `app` in place; the tree redraws once a frame).
- A component's own styles are `Name.css` beside it, scoped with `@scope ([data-s="Name"]) to ([data-s])`: every element a component renders at its top carries `data-s="Name"`.
- For design work on modules, `codebase-design` (deep modules, seams); for reviews, `code-review` (standards and spec, apart); for tests first, `tdd`.
- One step of lofisounds' checklist does not apply here: the app is not offered to agents as tools (`plans/adr/0003`).

## Names

No other lofisons product is named in the interface, the manual, the site or an error: things are called what they do (mix it, tuner, sampler, pitch shift, tape echo, lo-fi, sounds). The products' names appear only in `crates/vendor/README.md`, `SAMPLES.md`, `plans/` and past changelog entries. Identifiers that travel in a project file (`loki`, `draupnir`, `sindri`, `freya`, `valkyria`) and vendored crate names stay as they are.

Bifrost is named only as the sibling app it feeds (*send to bifrost*). In the app Bifrost Pocket is `bifrost pocket`, in code `pocket`; in writing, 🌈 with its name.

Bifrost Pocket is not Mjolnir, which is an app of its own (`plans/adr/0010`): nothing of this app's is named for it. Its own names are `pocket`: the Android package and the desktop app id `com.lofisons.bifrostpocket`, the origins `app://pocket/` and `pocket.app`, the storage keys `pocket.*`, the browser database `pocket`, the signing key `android/.keys/pocket.p12` (never committed). Only formats and other apps' identifiers keep the name: old `.mjolnir` sets still open, and `engine: "mjolnir"` stays in a project file.

## Before a ticket is done

Run what applies, and all of it before a ticket's `Status` becomes `done`:

- `cargo test --workspace`: the engine and every vendored crate, the file, no allocation in the audio callback.
- `pnpm check`: types.
- `pnpm test:unit`: pure modules, beside their files (from ticket 01).
- `pnpm build && pnpm test:ui`: the built app driven in a browser at phone and desktop sizes.
- `pnpm desktop:test:all`: the real desktop window (from ticket 25).

Look at what you drew: screenshots at 360 × 740, 412 × 800 and 1280 × 800, light and dark.

No GitHub Actions in this repository, ever: checks are these commands, run by hand or by the agent.

## Not here

Bifrost Pocket has no assistant, no AI of any kind, no chat, no MCP server and no plugin build, and no layout for a particular controller. Do not add one; that is what Bifrost is for.
